import { once } from "node:events";
import { rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createSubpilotServer } from "../server.mjs";

const results = [];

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

function waitForExit(child, ms = 3000) {
  return Promise.race([once(child, "exit"), sleep(ms)]);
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
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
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
        await once(ws, "open");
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

async function waitForEval(client, body, label, timeoutMs = 5000) {
  const startedAt = Date.now();
  let value;
  while (Date.now() - startedAt < timeoutMs) {
    value = await pageEval(client, body);
    if (value) return value;
    await sleep(150);
  }
  throw new Error(`${label}: ${JSON.stringify(value)}`);
}

async function login(client, email) {
  await pageEval(client, `
    document.querySelector("#loginEmailInput").value = ${JSON.stringify(email)};
    document.querySelector("#loginForm").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  `);
  await waitForEval(client, `return document.querySelector("#accountEmail").textContent.trim() === ${JSON.stringify(email)};`, `login ${email}`);
  assert(true, `server-backed login ${email}`);
}

async function logout(client) {
  await pageEval(client, `document.querySelector("#logoutButton").click();`);
  await sleep(150);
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
    formFields.nextBillingDate.value = "2026-08-15";
    formFields.payment.value = "Server QA Card";
    setWizardStep(3);
    const split = Array.from(document.querySelectorAll("[data-contribution-user]"))
      .map((input) => ({ userId: input.dataset.contributionUser, amount: Number(input.value) }));
    setWizardStep(4);
    await saveSubscriptionFromForm();
    return split;
  `);
}

async function main() {
  const { server } = await createSubpilotServer({ persist: false });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const appPort = server.address().port;
  const debugPort = 10323 + Math.floor(Math.random() * 1000);
  const userDataDir = path.join(tmpdir(), `subpilot-server-ui-${Date.now()}`);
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
    await client.send("Page.enable");
    await client.send("Runtime.enable");
    await sleep(600);
    await pageEval(client, `
      localStorage.clear();
      sessionStorage.clear();
      location.reload();
    `);
    await sleep(800);

    await login(client, "a@example.com");
    const backendState = await pageEval(client, `
      return {
        online: apiSession.online,
        hasActivityLog: Boolean(document.querySelector("#activityLogList")),
        hasInvitesNav: Boolean(document.querySelector('[data-view="invites"]'))
      };
    `);
    assert(backendState.online, "server-backed UI is online");
    assert(!backendState.hasActivityLog, "server-backed dashboard does not render activity log");
    assert(backendState.hasInvitesNav, "server-backed UI has independent invites page");

    const aFriendsState = await pageEval(client, `
      switchView("friends");
      return {
        text: document.querySelector("#friendsView").textContent,
        hasInviteList: Boolean(document.querySelector("#friendsView #subscriptionInviteList")),
        hasFriendDetailAction: Boolean(document.querySelector("[data-friend-detail]"))
      };
    `);
    assert(!aFriendsState.text.includes("Netflix Premium"), "server-backed friends page hides subscription item names");
    assert(!aFriendsState.hasInviteList, "server-backed friends page does not contain subscription invites");
    assert(!aFriendsState.hasFriendDetailAction, "server-backed friends page has no subscription detail action");

    const noEditButtons = await pageEval(client, `
      switchView("subscriptions");
      return document.querySelectorAll("[data-edit]").length === 0;
    `);
    assert(noEditButtons, "server-backed subscription cards do not show edit buttons");

    await logout(client);
    await login(client, "b@example.com");
    const seedInviteText = await pageEval(client, `
      switchView("invites");
      return document.querySelector("#subscriptionInviteList").textContent;
    `);
    assert(seedInviteText.includes("Netflix Premium"), "server-backed invite page shows existing pending shared invite");

    await logout(client);
    await login(client, "a@example.com");
    const split = await createSharedSubscription(client, "Server UI Odd Shared", 101);
    assert(split[0].amount === 51 && split[1].amount === 50, "server-backed UI equal split uses 51 and 50 for 101");
    assert(split.every((entry) => Number.isInteger(entry.amount)), "server-backed UI equal split stays integer");
    const createdState = await pageEval(client, `
      await syncStateFromApi();
      const item = subscriptions.find((entry) => entry.name === "Server UI Odd Shared");
      return {
        bStatus: getParticipantStatus(item, "user-b"),
        hasDeclinedNotice: notifications.some((notice) => notice.subscriptionId === item.id && notice.type === "subscription_decline")
      };
    `);
    assert(createdState.bStatus === "pending", "server-backed shared invite starts pending");
    assert(!createdState.hasDeclinedNotice, "server-backed shared creation does not create declined notification");

    await logout(client);
    await login(client, "b@example.com");
    const bInviteText = await pageEval(client, `
      switchView("invites");
      return document.querySelector("#subscriptionInviteList").textContent;
    `);
    assert(bInviteText.includes("Server UI Odd Shared"), "server-backed invite page shows new shared invite");
    const bFriendText = await pageEval(client, `
      switchView("friends");
      return document.querySelector("#friendsView").textContent;
    `);
    assert(!bFriendText.includes("Server UI Odd Shared"), "server-backed friends page still hides invited subscription names");
    await pageEval(client, `
      switchView("invites");
      Array.from(document.querySelectorAll("[data-decline-subscription]"))
        .find((button) => button.closest(".candidate-item").textContent.includes("Server UI Odd Shared"))
        .click();
    `);
    await sleep(500);
    await logout(client);
    await login(client, "a@example.com");
    const declinedNotice = await pageEval(client, `
      await syncStateFromApi();
      const item = subscriptions.find((entry) => entry.name === "Server UI Odd Shared");
      return notifications.some((notice) => notice.userId === "user-a" && notice.subscriptionId === item.id && notice.type === "subscription_decline");
    `);
    assert(declinedNotice, "server-backed declined notification appears after actual decline");

    await createSharedSubscription(client, "Server UI Accepted Shared", 100);
    await logout(client);
    await login(client, "b@example.com");
    const acceptDebug = await pageEval(client, `
      switchView("invites");
      const item = subscriptions.find((entry) => entry.name === "Server UI Accepted Shared");
      const result = await apiRequest("/api/subscriptions/" + item.id + "/respond", {
        method: "POST",
        body: JSON.stringify({ action: "accept" })
      });
      const state = await apiRequest("/api/state");
      hydrateStateFromApi(state);
      render();
      const stateItem = [...state.subscriptions, ...state.subscriptionInvites].find((entry) => entry.name === "Server UI Accepted Shared");
      return {
        resultStatus: result.subscription?.participants?.find((entry) => entry.userId === "user-b")?.status || "",
        stateStatus: stateItem?.participants?.find((entry) => entry.userId === "user-b")?.status || "",
        stateVisible: state.subscriptions.some((entry) => entry.name === "Server UI Accepted Shared"),
        stateInvite: state.subscriptionInvites.some((entry) => entry.name === "Server UI Accepted Shared")
      };
    `);
    assert(acceptDebug.resultStatus === "accepted" && acceptDebug.stateStatus === "accepted", "server-backed accept API marks participant accepted", JSON.stringify(acceptDebug));
    await sleep(700);
    const acceptedState = await pageEval(client, `
      switchView("subscriptions");
      const item = subscriptions.find((entry) => entry.name === "Server UI Accepted Shared");
      return {
        visible: document.querySelector("#subscriptionList").textContent.includes("Server UI Accepted Shared"),
        status: item ? getParticipantStatus(item, "user-b") : "missing",
        lastError: apiSession.lastError,
        names: subscriptions.map((entry) => ({ name: entry.name, status: getParticipantStatus(entry, "user-b") }))
      };
    `);
    assert(acceptedState.visible, "server-backed accepted shared subscription becomes visible", JSON.stringify(acceptedState));
    await pageEval(client, `
      Array.from(document.querySelectorAll("[data-leave-subscription]"))
        .find((button) => button.closest(".subscription-item").textContent.includes("Server UI Accepted Shared"))
        .click();
    `);
    await sleep(500);
    const leftVisible = await pageEval(client, `return document.querySelector("#subscriptionList").textContent.includes("Server UI Accepted Shared");`);
    assert(!leftVisible, "server-backed member can leave shared subscription");

    await logout(client);
    await login(client, "a@example.com");
    await pageEval(client, `
      switchView("subscriptions");
      Array.from(document.querySelectorAll("[data-toggle]"))
        .find((button) => button.closest(".subscription-item").textContent.includes("Netflix Premium"))
        .click();
    `);
    await sleep(500);
    const pausedState = await pageEval(client, `
      return {
        active: document.querySelector("#subscriptionList").textContent.includes("Netflix Premium"),
        history: (switchView("history"), document.querySelector("#historyList").textContent.includes("Netflix Premium"))
      };
    `);
    assert(!pausedState.active && pausedState.history, "server-backed pause moves subscription to history");
    await pageEval(client, `
      Array.from(document.querySelectorAll("#historyList [data-toggle]"))
        .find((button) => button.closest(".subscription-item").textContent.includes("Netflix Premium"))
        .click();
    `);
    await sleep(500);
    const restoredState = await pageEval(client, `
      switchView("subscriptions");
      return document.querySelector("#subscriptionList").textContent.includes("Netflix Premium");
    `);
    assert(restoredState, "server-backed restore moves subscription back to active list");
    await pageEval(client, `
      window.confirm = () => true;
      Array.from(document.querySelectorAll("[data-delete-subscription]"))
        .find((button) => button.closest(".subscription-item").textContent.includes("Server UI Accepted Shared"))
        .click();
    `);
    await sleep(500);
    const deletedState = await pageEval(client, `
      await syncStateFromApi();
      return !subscriptions.some((entry) => entry.name === "Server UI Accepted Shared");
    `);
    assert(deletedState, "server-backed creator can delete subscription");

    console.table(results);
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
