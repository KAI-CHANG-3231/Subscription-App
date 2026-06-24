import { createServer } from "node:http";
import { readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const root = process.cwd();
const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"]
]);

const results = [];

function step(message) {
  console.log(`[qa] ${message}`);
}

function pass(name) {
  results.push({ name, status: "PASS" });
}

function assert(condition, name, detail = "") {
  if (!condition) throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
  pass(name);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForExit(child, ms = 3000) {
  return Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    sleep(ms)
  ]);
}

function findChrome() {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error("Chrome or Edge was not found");
  return found;
}

function startServer() {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      const pathname = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
      const filePath = path.resolve(root, `.${pathname}`);
      if (!filePath.startsWith(root)) {
        response.writeHead(403);
        response.end("Forbidden");
        return;
      }
      const content = await readFile(filePath);
      response.writeHead(200, { "content-type": mimeTypes.get(path.extname(filePath)) || "application/octet-stream" });
      response.end(content);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    ws.addEventListener("message", (event) => {
      const raw = typeof event.data === "string" ? event.data : Buffer.from(event.data).toString("utf8");
      const message = JSON.parse(raw);
      if (!message.id || !this.pending.has(message.id)) return;
      const { resolve, reject } = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ id, method, params }));
    return Promise.race([
      new Promise((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error(`${method} timed out`)), 10000))
    ]);
  }

  evaluate(expression) {
    return this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    }).then((result) => {
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      }
      return result.result.value;
    });
  }
}

async function connect(port) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const targets = await fetch(`http://127.0.0.1:${port}/json`).then((response) => response.json());
      const page = targets.find((target) => target.type === "page");
      if (page?.webSocketDebuggerUrl) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener("open", resolve, { once: true });
          ws.addEventListener("error", reject, { once: true });
        });
        return new CdpClient(ws);
      }
    } catch {
      await sleep(100);
    }
  }
  throw new Error("Could not connect to headless browser");
}

async function pageEval(client, body) {
  return client.evaluate(`(async () => { ${body} })()`);
}

async function login(client, email) {
  await pageEval(client, `
    const devButton = document.querySelector('[data-dev-login="${email}"]');
    if (devButton) {
      devButton.click();
    } else {
      document.querySelector("#loginEmailInput").value = "${email}";
      document.querySelector("#loginForm").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    }
  `);
  await sleep(120);
  const account = await pageEval(client, `return document.querySelector("#accountEmail").textContent.trim();`);
  assert(account === email, `login ${email}`, account);
}

async function logout(client) {
  await pageEval(client, `document.querySelector("#logoutButton").click();`);
  await sleep(80);
}

async function createSharedSubscription(client, name, amount, friendIds = ["user-b"]) {
  return pageEval(client, `
    openDialog();
    formFields.name.value = ${JSON.stringify(name)};
    formFields.name.dispatchEvent(new Event("input", { bubbles: true }));
    formFields.ownerType.value = "shared";
    formFields.ownerType.dispatchEvent(new Event("change", { bubbles: true }));
    ${friendIds.map((id) => `
      document.querySelector('[data-friend-choice="${id}"]').checked = true;
      document.querySelector('[data-friend-choice="${id}"]').dispatchEvent(new Event("change", { bubbles: true }));
    `).join("")}
    setWizardStep(2);
    formFields.amount.value = ${JSON.stringify(String(amount))};
    formFields.amount.dispatchEvent(new Event("input", { bubbles: true }));
    formFields.nextBillingDate.value = "2026-07-15";
    formFields.payment.value = "QA Card";
    setWizardStep(3);
    const split = Array.from(document.querySelectorAll("[data-contribution-user]"))
      .map((input) => ({ userId: input.dataset.contributionUser, amount: Number(input.value) }));
    setWizardStep(4);
    await saveSubscriptionFromForm();
    return split;
  `);
}

async function runUserFlow(client, appUrl) {
  step("open app");
  await client.send("Page.enable");
  await client.send("Runtime.enable");
  await client.send("Page.navigate", { url: appUrl });
  await sleep(700);
  await pageEval(client, `
    localStorage.clear();
    location.reload();
  `);
  await sleep(700);

  step("login and verify simplified dashboard");
  await login(client, "a@example.com");
  const dashboardState = await pageEval(client, `
    switchView("dashboard");
    return {
      hasActivityLog: Boolean(document.querySelector("#activityLogList")),
      hasInvitesNav: Boolean(document.querySelector('[data-view="invites"]'))
    };
  `);
  assert(!dashboardState.hasActivityLog, "dashboard does not render activity log");
  assert(dashboardState.hasInvitesNav, "sidebar has independent invites page");

  step("verify friends page is relationship-only");
  const friendsState = await pageEval(client, `
    switchView("friends");
    return {
      text: document.querySelector("#friendsView").textContent,
      hasFriendDetailAction: Boolean(document.querySelector("[data-friend-detail]")),
      hasInviteList: Boolean(document.querySelector("#friendsView #subscriptionInviteList"))
    };
  `);
  assert(!friendsState.text.includes("Netflix Premium"), "friends page does not show subscription item names");
  assert(!friendsState.hasFriendDetailAction, "friends page has no expandable subscription detail action");
  assert(!friendsState.hasInviteList, "friends page does not contain subscription invite list");

  step("verify edit is removed and split is integer");
  const subscriptionActions = await pageEval(client, `
    switchView("subscriptions");
    return {
      editButtons: document.querySelectorAll("[data-edit]").length,
      hasToggle: Boolean(document.querySelector("[data-toggle]"))
    };
  `);
  assert(subscriptionActions.editButtons === 0, "subscription cards do not show edit buttons");
  assert(subscriptionActions.hasToggle, "subscription cards still support pause and restore");

  const oddSplit = await createSharedSubscription(client, "QA Odd Shared", 101);
  assert(oddSplit.length === 2, "shared subscription creates creator and friend contributions");
  assert(oddSplit[0].amount === 51 && oddSplit[1].amount === 50, "101 split between two users is 51 and 50");
  assert(oddSplit.every((entry) => Number.isInteger(entry.amount)), "equal split never creates decimal amounts");

  const creationNoticeState = await pageEval(client, `
    const item = subscriptions.find((entry) => entry.name === "QA Odd Shared");
    return {
      bStatus: getParticipantStatus(item, "user-b"),
      hasDeclinedNotice: notifications.some((notice) => notice.subscriptionId === item.id && notice.type === "subscription_declined")
    };
  `);
  assert(creationNoticeState.bStatus === "pending", "new shared invite starts as pending");
  assert(!creationNoticeState.hasDeclinedNotice, "creating a shared invite does not generate declined notification");

  step("verify independent invites page and decline notification");
  await logout(client);
  await login(client, "b@example.com");
  const bInviteState = await pageEval(client, `
    switchView("invites");
    return {
      text: document.querySelector("#subscriptionInviteList").textContent,
      acceptButtons: document.querySelectorAll("[data-accept-subscription]").length,
      declineButtons: document.querySelectorAll("[data-decline-subscription]").length
    };
  `);
  assert(bInviteState.text.includes("QA Odd Shared"), "invite page shows pending group subscription invite");
  assert(bInviteState.acceptButtons > 0 && bInviteState.declineButtons > 0, "invite page can accept or decline");
  const bFriendsAfterInvite = await pageEval(client, `
    switchView("friends");
    return document.querySelector("#friendsView").textContent;
  `);
  assert(!bFriendsAfterInvite.includes("QA Odd Shared"), "friends page still hides invited subscription names");

  await pageEval(client, `
    switchView("invites");
    Array.from(document.querySelectorAll("[data-decline-subscription]"))
      .find((button) => button.closest(".candidate-item").textContent.includes("QA Odd Shared"))
      .click();
  `);
  await logout(client);
  await login(client, "a@example.com");
  const declinedNoticeState = await pageEval(client, `
    const item = subscriptions.find((entry) => entry.name === "QA Odd Shared");
    return notifications.some((notice) => notice.userId === "user-a" && notice.subscriptionId === item.id && notice.type === "subscription_declined");
  `);
  assert(declinedNoticeState, "declined notification is created only after invitee declines");

  step("verify accept, leave, pause, restore, and delete");
  await createSharedSubscription(client, "QA Accepted Shared", 100);
  await logout(client);
  await login(client, "b@example.com");
  await pageEval(client, `
    switchView("invites");
    Array.from(document.querySelectorAll("[data-accept-subscription]"))
      .find((button) => button.closest(".candidate-item").textContent.includes("QA Accepted Shared"))
      .click();
  `);
  const acceptedVisible = await pageEval(client, `
    switchView("subscriptions");
    return document.querySelector("#subscriptionList").textContent.includes("QA Accepted Shared");
  `);
  assert(acceptedVisible, "accepted shared subscription becomes visible to invited user");
  const canLeave = await pageEval(client, `
    return Boolean(Array.from(document.querySelectorAll("[data-leave-subscription]"))
      .find((button) => button.closest(".subscription-item").textContent.includes("QA Accepted Shared")));
  `);
  assert(canLeave, "accepted group member can leave subscription");
  await pageEval(client, `
    Array.from(document.querySelectorAll("[data-leave-subscription]"))
      .find((button) => button.closest(".subscription-item").textContent.includes("QA Accepted Shared"))
      .click();
  `);
  const afterLeaveVisible = await pageEval(client, `return document.querySelector("#subscriptionList").textContent.includes("QA Accepted Shared");`);
  assert(!afterLeaveVisible, "left shared subscription leaves active list");

  await logout(client);
  await login(client, "a@example.com");
  await pageEval(client, `
    switchView("subscriptions");
    Array.from(document.querySelectorAll("[data-toggle]"))
      .find((button) => button.closest(".subscription-item").textContent.includes("Netflix Premium"))
      .click();
  `);
  const pausedState = await pageEval(client, `
    return {
      active: document.querySelector("#subscriptionList").textContent.includes("Netflix Premium"),
      history: (switchView("history"), document.querySelector("#historyList").textContent.includes("Netflix Premium"))
    };
  `);
  assert(!pausedState.active && pausedState.history, "paused subscription moves from active list to history");
  await pageEval(client, `
    Array.from(document.querySelectorAll("#historyList [data-toggle]"))
      .find((button) => button.closest(".subscription-item").textContent.includes("Netflix Premium"))
      .click();
  `);
  const restoredState = await pageEval(client, `
    switchView("subscriptions");
    return document.querySelector("#subscriptionList").textContent.includes("Netflix Premium");
  `);
  assert(restoredState, "history subscription can be restored");

  await pageEval(client, `
    window.confirm = () => true;
    Array.from(document.querySelectorAll("[data-delete-subscription]"))
      .find((button) => button.closest(".subscription-item").textContent.includes("QA Accepted Shared"))
      .click();
  `);
  const deletedState = await pageEval(client, `return !subscriptions.some((entry) => entry.name === "QA Accepted Shared");`);
  assert(deletedState, "creator can delete subscription");

  console.table(results);
}

async function main() {
  const server = await startServer();
  const appPort = server.address().port;
  const debugPort = 9223 + Math.floor(Math.random() * 1000);
  const userDataDir = path.join(tmpdir(), `subpilot-qa-${Date.now()}`);
  const browser = spawn(findChrome(), [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--disable-extensions",
    "--disable-background-networking",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-allow-origins=*",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    `http://127.0.0.1:${appPort}/index.html`
  ], { stdio: "ignore" });

  try {
    const client = await connect(debugPort);
    await runUserFlow(client, `http://127.0.0.1:${appPort}/index.html`);
  } finally {
    browser.kill();
    await waitForExit(browser);
    server.close();
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((error) => {
  console.error(error);
  if (results.length) console.table(results);
  process.exit(1);
});
