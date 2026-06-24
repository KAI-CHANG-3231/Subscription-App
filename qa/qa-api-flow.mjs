import { once } from "node:events";
import { createSubpilotServer } from "../server.mjs";

const results = [];

function pass(name) {
  results.push({ name, status: "PASS" });
}

function assert(condition, name, detail = "") {
  if (!condition) {
    throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
  }
  pass(name);
}

async function request(baseUrl, method, path, body, token, extraHeaders = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...extraHeaders
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const payload = await response.json();
  return { status: response.status, payload };
}

async function login(baseUrl, email) {
  const { status, payload } = await request(baseUrl, "POST", "/api/login", { email });
  assert(status === 200 && payload.token && payload.user.email === email, `API 登入 ${email}`);
  return payload;
}

async function main() {
  const { server } = await createSubpilotServer({ persist: false });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const a = await login(baseUrl, "a@example.com");
    const b = await login(baseUrl, "b@example.com");

    const aState = await request(baseUrl, "GET", "/api/state", null, a.token);
    assert(aState.payload.subscriptions.some((item) => item.name === "牛奶配送"), "A 可透過後端取得自己的個人訂閱");

    const bState = await request(baseUrl, "GET", "/api/state", null, b.token);
    assert(!bState.payload.subscriptions.some((item) => item.name === "牛奶配送"), "B 不能透過後端取得 A 的個人訂閱");
    assert(bState.payload.subscriptionInvites.some((item) => item.name === "Netflix Premium"), "B 可透過後端看到待同意共享邀請");

    const milk = aState.payload.subscriptions.find((item) => item.name === "牛奶配送");
    const forbiddenPatch = await request(baseUrl, "PATCH", `/api/subscriptions/${milk.id}`, { amount: 1 }, b.token);
    assert(forbiddenPatch.status === 403, "B 不能越權修改 A 的個人訂閱");

    const z = await login(baseUrl, "z@example.com");
    const friendRequest = await request(baseUrl, "POST", "/api/friends/request", { email: "z@example.com" }, a.token);
    assert(friendRequest.status === 201 && friendRequest.payload.friend.status === "pending", "好友 API 會先建立待同意邀請");
    const acceptFriend = await request(baseUrl, "POST", `/api/friends/${a.user.id}/accept`, {}, z.token);
    assert(acceptFriend.status === 200 && acceptFriend.payload.friend.status === "accepted", "好友 API 必須由受邀者同意才成立");

    const aNotifications = await request(baseUrl, "GET", "/api/state", null, a.token);
    const friendNotice = aNotifications.payload.notifications.find((item) => item.type === "friend_response" && item.actorUserId === z.user.id);
    assert(Boolean(friendNotice && !friendNotice.readAt), "API creates unread friend response notification");
    const readFriendNotice = await request(baseUrl, "POST", `/api/notifications/${friendNotice.id}/read`, {}, a.token);
    assert(readFriendNotice.status === 200 && readFriendNotice.payload.notification.readAt, "API can mark one notification read");
    const aNotificationsAfterRead = await request(baseUrl, "GET", "/api/state", null, a.token);
    assert(aNotificationsAfterRead.payload.notifications.find((item) => item.id === friendNotice.id)?.readAt, "notification read state persists in API state");
    const clearNotifications = await request(baseUrl, "DELETE", "/api/notifications", {}, a.token);
    assert(clearNotifications.status === 200 && clearNotifications.payload.removed >= 1, "API can clear current user notifications");
    const aNotificationsAfterClear = await request(baseUrl, "GET", "/api/state", null, a.token);
    assert(!aNotificationsAfterClear.payload.notifications.some((item) => item.id === friendNotice.id), "cleared notification no longer appears in API state");

    const sharedCreate = await request(baseUrl, "POST", "/api/subscriptions", {
      name: "API 團體訂閱",
      amount: 600,
      nextBillingDate: "2026-08-01",
      ownerType: "shared",
      editPermission: "creator_only",
      shareEmails: ["z@example.com"]
    }, a.token);
    assert(sharedCreate.status === 201, "A 可用已同意好友建立共享訂閱");
    assert(sharedCreate.payload.subscription.participants.find((item) => item.userId === z.user.id)?.status === "pending", "共享訂閱新成員預設待同意");

    const invalidSharedCreate = await request(baseUrl, "POST", "/api/subscriptions", {
      name: "API 非好友共享",
      amount: 300,
      nextBillingDate: "2026-08-02",
      ownerType: "shared",
      shareEmails: ["not-friend@example.com"]
    }, a.token);
    assert(invalidSharedCreate.status === 403, "後端會拒絕把非好友加入共享訂閱");

    const acceptShared = await request(baseUrl, "POST", `/api/subscriptions/${sharedCreate.payload.subscription.id}/respond`, { action: "accept" }, z.token);
    assert(acceptShared.status === 200, "Z 可同意共享訂閱");
    const disabledEdit = await request(baseUrl, "PATCH", `/api/subscriptions/${sharedCreate.payload.subscription.id}`, { amount: 660 }, a.token);
    assert(disabledEdit.status === 403 && disabledEdit.payload.error === "subscription_edit_disabled", "API rejects regular subscription edits after creation");

    const pauseShared = await request(baseUrl, "PATCH", `/api/subscriptions/${sharedCreate.payload.subscription.id}`, { status: "paused" }, a.token);
    assert(pauseShared.status === 200 && pauseShared.payload.subscription.status === "paused", "API still allows creator to pause subscription");
    const resumeShared = await request(baseUrl, "PATCH", `/api/subscriptions/${sharedCreate.payload.subscription.id}`, { status: "active" }, a.token);
    assert(resumeShared.status === 200 && resumeShared.payload.subscription.status === "active", "API still allows creator to restore subscription");

    const oddSplit = await request(baseUrl, "POST", "/api/subscriptions", {
      name: "Odd Split API shared",
      amount: 101,
      nextBillingDate: "2026-08-03",
      ownerType: "shared",
      shareEmails: ["z@example.com"]
    }, a.token);
    assert(oddSplit.status === 201, "API can create odd-amount shared subscription");
    const oddAmounts = oddSplit.payload.subscription.contributions.map((entry) => entry.amount).sort((x, y) => y - x);
    assert(oddAmounts[0] === 51 && oddAmounts[1] === 50 && oddAmounts.every(Number.isInteger), "API equal split uses integer amounts for odd totals");

    const c = await login(baseUrl, "c@example.com");
    const d = await login(baseUrl, "d@example.com");
    const e = await login(baseUrl, "e@example.com");
    for (const teammate of [c, d, e]) {
      await request(baseUrl, "POST", "/api/friends/request", { email: teammate.user.email }, a.token);
      await request(baseUrl, "POST", `/api/friends/${a.user.id}/accept`, {}, teammate.token);
    }
    const sharedNotice = await request(baseUrl, "POST", "/api/subscriptions", {
      name: "Notification API shared",
      amount: 900,
      nextBillingDate: "2026-09-01",
      ownerType: "shared",
      shareEmails: [c.user.email, d.user.email, e.user.email]
    }, a.token);
    assert(sharedNotice.status === 201, "shared notification scenario can be created");
    const aBeforeDeclineState = await request(baseUrl, "GET", "/api/state", null, a.token);
    assert(!aBeforeDeclineState.payload.notifications.some((item) => item.subscriptionId === sharedNotice.payload.subscription.id && item.type === "subscription_decline"), "shared invite creation does not create decline notification");
    await request(baseUrl, "POST", `/api/subscriptions/${sharedNotice.payload.subscription.id}/respond`, { action: "accept" }, c.token);
    await request(baseUrl, "POST", `/api/subscriptions/${sharedNotice.payload.subscription.id}/respond`, { action: "accept" }, d.token);
    const declineNotice = await request(baseUrl, "POST", `/api/subscriptions/${sharedNotice.payload.subscription.id}/respond`, { action: "decline" }, e.token);
    assert(declineNotice.status === 200, "shared decline response succeeds");
    const aNoticeState = await request(baseUrl, "GET", "/api/state", null, a.token);
    const cNoticeState = await request(baseUrl, "GET", "/api/state", null, c.token);
    const dNoticeState = await request(baseUrl, "GET", "/api/state", null, d.token);
    const hasDeclineNotice = (state) => state.payload.notifications.some((item) => (
      item.subscriptionId === sharedNotice.payload.subscription.id
      && item.actorUserId === e.user.id
      && item.type === "subscription_decline"
    ));
    assert(hasDeclineNotice(aNoticeState), "creator receives shared decline notification");
    assert(hasDeclineNotice(cNoticeState), "accepted member C receives shared decline notification");
    assert(hasDeclineNotice(dNoticeState), "accepted member D receives shared decline notification");

    const notificationOff = await request(baseUrl, "PATCH", "/api/settings", { notificationEnabled: false }, a.token);
    assert(notificationOff.payload.settings.notificationEnabled === false, "notification toggle can be disabled");
    const f = await login(baseUrl, "f@example.com");
    await request(baseUrl, "POST", "/api/friends/request", { email: f.user.email }, a.token);
    await request(baseUrl, "POST", `/api/friends/${a.user.id}/accept`, {}, f.token);
    const quietShared = await request(baseUrl, "POST", "/api/subscriptions", {
      name: "Quiet notification API shared",
      amount: 300,
      nextBillingDate: "2026-09-02",
      ownerType: "shared",
      shareEmails: [f.user.email]
    }, a.token);
    await request(baseUrl, "POST", `/api/subscriptions/${quietShared.payload.subscription.id}/respond`, { action: "decline" }, f.token);
    const quietAState = await request(baseUrl, "GET", "/api/state", null, a.token);
    assert(!quietAState.payload.notifications.some((item) => (
      item.subscriptionId === quietShared.payload.subscription.id
      && item.actorUserId === f.user.id
      && item.type === "subscription_decline"
    )), "disabled notification toggle suppresses new notices");
    await request(baseUrl, "PATCH", "/api/settings", { notificationEnabled: true }, a.token);

    const reminderSettings = await request(baseUrl, "PATCH", "/api/settings", {
      reminderEmail: "a-reminder@example.com",
      defaultReminderDays: 5,
      emailReminderEnabled: true
    }, a.token);
    assert(reminderSettings.status === 200 && reminderSettings.payload.settings.reminderEmail === "a-reminder@example.com", "後端可儲存使用者提醒 Email 與提前天數");

    const reminderSubscription = await request(baseUrl, "POST", "/api/subscriptions", {
      name: "API 即將扣款",
      amount: 199,
      nextBillingDate: "2026-06-22",
      ownerType: "personal",
      reminderDays: 5
    }, a.token);
    assert(reminderSubscription.status === 201, "後端可建立即將到期訂閱供提醒掃描");

    const preview = await request(baseUrl, "GET", "/api/reminders/preview?today=2026-06-20", null, a.token);
    assert(preview.status === 200 && preview.payload.reminders.some((item) => item.name === "API 即將扣款"), "後端可預覽即將寄送的提醒");

    const reminderRun = await request(baseUrl, "POST", "/api/reminders/run", { today: "2026-06-20" }, a.token);
    assert(reminderRun.status === 200 && reminderRun.payload.queued.some((item) => item.to === "a-reminder@example.com"), "後端會將到期提醒排入 Email outbox");

    const duplicateRun = await request(baseUrl, "POST", "/api/reminders/run", { today: "2026-06-20" }, a.token);
    assert(duplicateRun.payload.skipped.some((item) => item.reason === "duplicate"), "後端提醒排程會避免同一扣款日重複寄送");

    const stateWithOutbox = await request(baseUrl, "GET", "/api/state", null, a.token);
    assert(stateWithOutbox.payload.emailOutbox.some((item) => item.subject.includes("API 即將扣款")), "使用者狀態會包含自己的 Email outbox 紀錄");

    const emailStatus = await request(baseUrl, "GET", "/api/email/status", null, a.token);
    assert(emailStatus.status === 200 && emailStatus.payload.configured === false, "default email sender is not configured");
    const googleStatus = await request(baseUrl, "GET", "/api/google/status", null, a.token);
    assert(googleStatus.status === 200 && googleStatus.payload.configured === false, "default Google OAuth is not configured");
    const googleStart = await request(baseUrl, "POST", "/api/google/oauth/start", {}, a.token);
    assert(googleStart.status === 503 && googleStart.payload.error === "google_oauth_not_configured", "Google OAuth start is blocked when unconfigured");
    const queuedOutboxItem = stateWithOutbox.payload.emailOutbox.find((item) => item.userId === a.user.id);
    const blockedSend = await request(baseUrl, "POST", `/api/email/outbox/${queuedOutboxItem.id}/send`, {}, a.token);
    assert(blockedSend.status === 503 && blockedSend.payload.error === "email_sender_not_configured", "unconfigured email sender does not fake delivery");

    await request(baseUrl, "PATCH", "/api/settings", { emailReminderEnabled: false }, a.token);
    const disabledRun = await request(baseUrl, "POST", "/api/reminders/run", { today: "2026-06-21" }, a.token);
    assert(disabledRun.payload.skipped.some((item) => item.reason === "email_reminder_disabled"), "關閉 Email 提醒後後端不會排程寄信");

    const importResult = await request(baseUrl, "POST", "/api/import/subscriptions", {
      items: [
        {
          name: "API CSV 個人訂閱",
          amount: 456,
          nextBillingDate: "2026-10-01",
          ownerType: "personal",
          cycle: "monthly",
          category: "匯入測試",
          payment: "信用卡",
          reminderDays: 3
        }
      ]
    }, a.token);
    assert(importResult.status === 200 && importResult.payload.imported.some((item) => item.name === "API CSV 個人訂閱"), "後端 CSV 匯入 API 可建立個人訂閱");

    const bAfterImport = await request(baseUrl, "GET", "/api/state", null, b.token);
    assert(!bAfterImport.payload.subscriptions.some((item) => item.name === "API CSV 個人訂閱"), "CSV 匯入到後端後仍維持使用者隔離");

    const invalidImport = await request(baseUrl, "POST", "/api/import/subscriptions", {
      items: [
        {
          name: "API CSV 非好友共享",
          amount: 777,
          nextBillingDate: "2026-10-02",
          ownerType: "shared",
          shareEmails: ["not-friend@example.com"]
        }
      ]
    }, a.token);
    assert(invalidImport.payload.skipped.some((item) => item.error === "shared_members_must_be_accepted_friends"), "後端 CSV 匯入會拒絕非好友共享資料");

    const unauth = await request(baseUrl, "GET", "/api/state");
    assert(unauth.status === 401, "未登入不能讀取後端狀態");

    const { server: mockServer } = await createSubpilotServer({ persist: false, emailMode: "mock" });
    mockServer.listen(0, "127.0.0.1");
    await once(mockServer, "listening");
    try {
      const mockBaseUrl = `http://127.0.0.1:${mockServer.address().port}`;
      const mockUser = await login(mockBaseUrl, "mock@example.com");
      const mockStatus = await request(mockBaseUrl, "GET", "/api/email/status", null, mockUser.token);
      assert(mockStatus.payload.configured === true && mockStatus.payload.mode === "mock", "mock email sender reports configured");
      await request(mockBaseUrl, "PATCH", "/api/settings", {
        reminderEmail: "mock-reminder@example.com",
        defaultReminderDays: 5,
        emailReminderEnabled: true
      }, mockUser.token);
      await request(mockBaseUrl, "POST", "/api/subscriptions", {
        name: "Mock Email Reminder",
        amount: 99,
        nextBillingDate: "2026-06-22",
        ownerType: "personal",
        reminderDays: 5
      }, mockUser.token);
      const mockRun = await request(mockBaseUrl, "POST", "/api/reminders/run", { today: "2026-06-20" }, mockUser.token);
      const mockOutboxItem = mockRun.payload.queued[0];
      const mockSend = await request(mockBaseUrl, "POST", `/api/email/outbox/${mockOutboxItem.id}/send`, {}, mockUser.token);
      assert(mockSend.status === 200 && mockSend.payload.outboxItem.status === "sent", "mock email sender marks outbox item sent");
    } finally {
      mockServer.close();
    }

    const { server: batchServer } = await createSubpilotServer({ persist: false, emailMode: "mock", adminToken: "admin-secret" });
    batchServer.listen(0, "127.0.0.1");
    await once(batchServer, "listening");
    try {
      const batchBaseUrl = `http://127.0.0.1:${batchServer.address().port}`;
      const batchA = await login(batchBaseUrl, "batch-a@example.com");
      const batchB = await login(batchBaseUrl, "batch-b@example.com");
      await request(batchBaseUrl, "PATCH", "/api/settings", {
        reminderEmail: "batch-a-reminder@example.com",
        defaultReminderDays: 5,
        emailReminderEnabled: true
      }, batchA.token);
      await request(batchBaseUrl, "PATCH", "/api/settings", {
        reminderEmail: "batch-b-reminder@example.com",
        defaultReminderDays: 5,
        emailReminderEnabled: true
      }, batchB.token);
      await request(batchBaseUrl, "POST", "/api/subscriptions", {
        name: "Batch A Reminder",
        amount: 111,
        nextBillingDate: "2026-06-22",
        ownerType: "personal",
        reminderDays: 5
      }, batchA.token);
      await request(batchBaseUrl, "POST", "/api/subscriptions", {
        name: "Batch B Reminder",
        amount: 222,
        nextBillingDate: "2026-06-22",
        ownerType: "personal",
        reminderDays: 5
      }, batchB.token);
      const unauthorizedBatch = await request(batchBaseUrl, "POST", "/api/admin/reminders/run", { today: "2026-06-20" });
      assert(unauthorizedBatch.status === 401, "admin reminder batch requires admin token");
      const batchStatus = await request(batchBaseUrl, "GET", "/api/admin/reminders/status", null, null, { "x-subpilot-admin-token": "admin-secret" });
      assert(batchStatus.status === 200 && batchStatus.payload.email.mode === "mock", "admin reminder status reports email mode");
      const batchRun = await request(batchBaseUrl, "POST", "/api/admin/reminders/run", { today: "2026-06-20" }, null, { "x-subpilot-admin-token": "admin-secret" });
      assert(batchRun.status === 200 && batchRun.payload.totals.sent >= 2, "admin reminder batch sends due reminders");
      const batchAState = await request(batchBaseUrl, "GET", "/api/state", null, batchA.token);
      const batchBState = await request(batchBaseUrl, "GET", "/api/state", null, batchB.token);
      assert(batchAState.payload.emailOutbox.some((item) => item.to === "batch-a-reminder@example.com" && item.status === "sent"), "batch user A sees only own sent reminder");
      assert(!batchAState.payload.emailOutbox.some((item) => item.to === "batch-b-reminder@example.com"), "batch user A cannot see user B reminder outbox");
      assert(batchBState.payload.emailOutbox.some((item) => item.to === "batch-b-reminder@example.com" && item.status === "sent"), "batch user B sees only own sent reminder");
    } finally {
      batchServer.close();
    }

    const { server: codedServer } = await createSubpilotServer({ persist: false, loginCode: "246810" });
    codedServer.listen(0, "127.0.0.1");
    await once(codedServer, "listening");
    try {
      const codedBaseUrl = `http://127.0.0.1:${codedServer.address().port}`;
      const codedConfig = await request(codedBaseUrl, "GET", "/api/login/config");
      assert(codedConfig.payload.codeRequired === true, "login config reports code requirement");
      const missingCodeLogin = await request(codedBaseUrl, "POST", "/api/login", { email: "coded@example.com" });
      assert(missingCodeLogin.status === 401 && missingCodeLogin.payload.error === "login_code_required", "login code blocks email-only login");
      const codedLogin = await request(codedBaseUrl, "POST", "/api/login", { email: "coded@example.com", code: "246810" });
      assert(codedLogin.status === 200 && codedLogin.payload.token, "correct login code allows session");
    } finally {
      codedServer.close();
    }

    const { server: emailCodeServer } = await createSubpilotServer({
      persist: false,
      emailMode: "mock",
      emailLoginCodesEnabled: true,
      devLoginCodeResponse: true
    });
    emailCodeServer.listen(0, "127.0.0.1");
    await once(emailCodeServer, "listening");
    try {
      const emailCodeBaseUrl = `http://127.0.0.1:${emailCodeServer.address().port}`;
      const emailCodeConfig = await request(emailCodeBaseUrl, "GET", "/api/login/config");
      assert(emailCodeConfig.payload.codeRequired === true && emailCodeConfig.payload.codeMode === "email", "email login code mode is advertised");
      const loginCodeA = await request(emailCodeBaseUrl, "POST", "/api/login/request-code", { email: "code-a@example.com" });
      assert(loginCodeA.status === 200 && loginCodeA.payload.devCode && loginCodeA.payload.deliveryStatus === "sent", "email login code can be requested");
      const wrongEmailLogin = await request(emailCodeBaseUrl, "POST", "/api/login", { email: "code-b@example.com", code: loginCodeA.payload.devCode });
      assert(wrongEmailLogin.status === 401, "email login code cannot be reused for another email");
      const correctEmailLogin = await request(emailCodeBaseUrl, "POST", "/api/login", { email: "code-a@example.com", code: loginCodeA.payload.devCode });
      assert(correctEmailLogin.status === 200 && correctEmailLogin.payload.token, "email login code allows matching email login");
      const reuseEmailLogin = await request(emailCodeBaseUrl, "POST", "/api/login", { email: "code-a@example.com", code: loginCodeA.payload.devCode });
      assert(reuseEmailLogin.status === 401, "email login code is one-time use");
    } finally {
      emailCodeServer.close();
    }

    const { server: logoutServer } = await createSubpilotServer({ persist: false });
    logoutServer.listen(0, "127.0.0.1");
    await once(logoutServer, "listening");
    try {
      const logoutBaseUrl = `http://127.0.0.1:${logoutServer.address().port}`;
      const logoutUser = await login(logoutBaseUrl, "logout@example.com");
      const stateBeforeLogout = await request(logoutBaseUrl, "GET", "/api/state", null, logoutUser.token);
      assert(stateBeforeLogout.status === 200, "session token can read state before logout");
      const logoutResult = await request(logoutBaseUrl, "POST", "/api/logout", {}, logoutUser.token);
      assert(logoutResult.status === 200, "logout API revokes current session");
      const stateAfterLogout = await request(logoutBaseUrl, "GET", "/api/state", null, logoutUser.token);
      assert(stateAfterLogout.status === 401, "revoked session token cannot read state");
    } finally {
      logoutServer.close();
    }

    const { server: ttlServer } = await createSubpilotServer({ persist: false, sessionTtlMs: 1 });
    ttlServer.listen(0, "127.0.0.1");
    await once(ttlServer, "listening");
    try {
      const ttlBaseUrl = `http://127.0.0.1:${ttlServer.address().port}`;
      const ttlUser = await login(ttlBaseUrl, "ttl@example.com");
      await new Promise((resolve) => setTimeout(resolve, 5));
      const expiredState = await request(ttlBaseUrl, "GET", "/api/state", null, ttlUser.token);
      assert(expiredState.status === 401, "expired session token cannot read state");
    } finally {
      ttlServer.close();
    }

    const { server: googleServer } = await createSubpilotServer({
      persist: false,
      googleClientId: "google-client-id.test",
      googleClientSecret: "google-secret.test",
      googleRedirectUri: "http://127.0.0.1:4173/api/google/oauth/callback"
    });
    googleServer.listen(0, "127.0.0.1");
    await once(googleServer, "listening");
    try {
      const googleBaseUrl = `http://127.0.0.1:${googleServer.address().port}`;
      const googleUser = await login(googleBaseUrl, "google@example.com");
      const configuredGoogleStatus = await request(googleBaseUrl, "GET", "/api/google/status", null, googleUser.token);
      assert(configuredGoogleStatus.payload.configured === true && !("clientSecret" in configuredGoogleStatus.payload), "configured Google status hides secrets");
      const configuredGoogleStart = await request(googleBaseUrl, "POST", "/api/google/oauth/start", {}, googleUser.token);
      assert(configuredGoogleStart.status === 200 && configuredGoogleStart.payload.authUrl.includes("accounts.google.com"), "configured Google OAuth returns auth URL");
      assert(configuredGoogleStart.payload.authUrl.includes("client_id=google-client-id.test"), "Google OAuth auth URL includes client id");
      assert(!configuredGoogleStart.payload.authUrl.includes("google-secret.test"), "Google OAuth auth URL does not expose client secret");
    } finally {
      googleServer.close();
    }

    const googleFetchCalls = [];
    const googleCallbackFetch = async (url, options = {}) => {
      googleFetchCalls.push({ url, options });
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({
          access_token: "mock-google-access-token",
          refresh_token: "mock-google-refresh-token",
          expires_in: 3600,
          scope: "openid email profile https://www.googleapis.com/auth/gmail.send"
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (url === "https://www.googleapis.com/oauth2/v3/userinfo") {
        return new Response(JSON.stringify({ email: "google-linked@example.com", name: "Google Linked" }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ error: "unexpected_url" }), { status: 404, headers: { "content-type": "application/json" } });
    };
    const { server: googleCallbackServer } = await createSubpilotServer({
      persist: false,
      googleClientId: "callback-client-id.test",
      googleClientSecret: "callback-secret.test",
      googleRedirectUri: "http://127.0.0.1:4173/api/google/oauth/callback",
      googleFetchImpl: googleCallbackFetch
    });
    googleCallbackServer.listen(0, "127.0.0.1");
    await once(googleCallbackServer, "listening");
    try {
      const callbackBaseUrl = `http://127.0.0.1:${googleCallbackServer.address().port}`;
      const callbackUser = await login(callbackBaseUrl, "callback@example.com");
      const startCallback = await request(callbackBaseUrl, "POST", "/api/google/oauth/start", {}, callbackUser.token);
      const invalidCallback = await request(callbackBaseUrl, "GET", "/api/google/oauth/callback?code=bad-code&state=missing-state");
      assert(invalidCallback.status === 400 && invalidCallback.payload.error === "invalid_google_oauth_state", "Google OAuth callback rejects invalid state");
      const goodCallback = await request(callbackBaseUrl, "GET", `/api/google/oauth/callback?code=mock-auth-code&state=${startCallback.payload.state}`);
      assert(goodCallback.status === 200 && goodCallback.payload.googleAccount.email === "google-linked@example.com", "Google OAuth callback links account");
      const linkedStatus = await request(callbackBaseUrl, "GET", "/api/google/status", null, callbackUser.token);
      assert(linkedStatus.payload.connected === true && linkedStatus.payload.email === "google-linked@example.com", "Google status shows linked account");
      const linkedState = await request(callbackBaseUrl, "GET", "/api/state", null, callbackUser.token);
      assert(linkedState.payload.googleAccount.connected === true && !("accessToken" in linkedState.payload.googleAccount), "API state exposes sanitized Google account");
      assert(googleFetchCalls.some((call) => call.url === "https://oauth2.googleapis.com/token"), "Google callback exchanges authorization code");
      assert(googleFetchCalls.some((call) => call.url === "https://www.googleapis.com/oauth2/v3/userinfo"), "Google callback fetches user info");
    } finally {
      googleCallbackServer.close();
    }

    const { server: noDevServer } = await createSubpilotServer({ persist: false, devAccountsEnabled: false });
    noDevServer.listen(0, "127.0.0.1");
    await once(noDevServer, "listening");
    try {
      const noDevBaseUrl = `http://127.0.0.1:${noDevServer.address().port}`;
      const noDevConfig = await request(noDevBaseUrl, "GET", "/api/login/config");
      assert(noDevConfig.payload.devAccountsEnabled === false, "login config can hide development accounts");
    } finally {
      noDevServer.close();
    }

    console.table(results);
  } finally {
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  if (results.length) console.table(results);
  process.exit(1);
});
