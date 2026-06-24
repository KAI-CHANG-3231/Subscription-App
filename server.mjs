import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbPath = path.join(__dirname, ".data", "subpilot-db.json");

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"]
]);

export async function createSubpilotServer(options = {}) {
  const root = options.root || __dirname;
  const dbPath = options.dbPath || defaultDbPath;
  const persist = options.persist !== false;
  const db = await loadDb(dbPath, persist);
  const loginCodes = new Map();
  const sessionTtlMs = Number(options.sessionTtlMs || process.env.SUBPILOT_SESSION_TTL_MS || 7 * 24 * 60 * 60 * 1000);
  const loginCode = String(options.loginCode || process.env.SUBPILOT_LOGIN_CODE || "").trim();
  const emailLoginCodesEnabled = options.emailLoginCodesEnabled ?? process.env.SUBPILOT_EMAIL_LOGIN_CODES === "true";
  const devLoginCodeResponse = options.devLoginCodeResponse ?? process.env.SUBPILOT_DEV_LOGIN_CODE_RESPONSE === "true";
  const devAccountsEnabled = options.devAccountsEnabled ?? process.env.SUBPILOT_SHOW_DEV_ACCOUNTS !== "false";
  const adminToken = String(options.adminToken || process.env.SUBPILOT_ADMIN_TOKEN || "").trim();
  const reminderSchedulerEnabled = options.reminderSchedulerEnabled ?? process.env.SUBPILOT_REMINDER_SCHEDULER === "true";
  const reminderSchedulerIntervalMs = Number(options.reminderSchedulerIntervalMs || process.env.SUBPILOT_REMINDER_INTERVAL_MS || 86400000);
  const emailRuntime = {
    mode: options.emailMode || process.env.SUBPILOT_EMAIL_MODE || process.env.GMAIL_SEND_MODE || "disabled",
    gmailAccessToken: options.gmailAccessToken || process.env.GMAIL_ACCESS_TOKEN || "",
    fetchImpl: options.fetchImpl || globalThis.fetch
  };
  const googleRuntime = {
    clientId: options.googleClientId || process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: options.googleClientSecret || process.env.GOOGLE_CLIENT_SECRET || "",
    redirectUri: options.googleRedirectUri || process.env.GOOGLE_REDIRECT_URI || "http://127.0.0.1:4173/api/google/oauth/callback",
    scopes: options.googleScopes || process.env.GOOGLE_OAUTH_SCOPES || "openid email profile https://www.googleapis.com/auth/gmail.send",
    fetchImpl: options.googleFetchImpl || options.fetchImpl || globalThis.fetch
  };

  async function save() {
    if (!persist) return;
    await mkdir(path.dirname(dbPath), { recursive: true });
    await writeFile(dbPath, JSON.stringify(db, null, 2), "utf8");
  }

  async function handler(request, response) {
    try {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      if (url.pathname.startsWith("/api/")) {
        await handleApi({
          request,
          response,
          url,
          db,
          save,
          emailRuntime,
          googleRuntime,
          loginCodes,
          sessionTtlMs,
          loginCode,
          emailLoginCodesEnabled,
          devLoginCodeResponse,
          devAccountsEnabled,
          adminToken,
          reminderSchedulerEnabled,
          reminderSchedulerIntervalMs
        });
        return;
      }
      await serveStatic({ request, response, url, root });
    } catch (error) {
      sendJson(response, 500, { error: "server_error", message: error.message });
    }
  }

  const server = createServer(handler);
  let reminderSchedulerHandle = null;
  if (reminderSchedulerEnabled && adminToken) {
    reminderSchedulerHandle = setInterval(async () => {
      try {
        await runReminderBatch(db, emailRuntime, toDateInputValue(new Date()));
        await save();
      } catch {
        // Scheduler errors should not crash the development server.
      }
    }, Math.max(60000, reminderSchedulerIntervalMs));
    reminderSchedulerHandle.unref?.();
    server.on("close", () => clearInterval(reminderSchedulerHandle));
  }

  return {
    db,
    server
  };
}

async function loadDb(dbPath, persist) {
  if (persist && existsSync(dbPath)) {
    return JSON.parse(await readFile(dbPath, "utf8"));
  }
  return seedDb();
}

function seedDb() {
  return {
    users: [
      { id: "user-a", name: "A 使用者", email: "a@example.com" },
      { id: "user-b", name: "B 使用者", email: "b@example.com" }
    ],
    friends: [
      { id: createId(), userId: "user-a", friendUserId: "user-b", requestedByUserId: "user-a", status: "accepted", createdAt: nowIso(), respondedAt: nowIso() },
      { id: createId(), userId: "user-b", friendUserId: "user-a", requestedByUserId: "user-a", status: "accepted", createdAt: nowIso(), respondedAt: nowIso() }
    ],
    subscriptions: [
      {
        id: createId(),
        name: "Netflix Premium",
        amount: 390,
        currency: "TWD",
        cycle: "monthly",
        nextBillingDate: "2026-07-01",
        category: "影音娛樂",
        payment: "信用卡",
        reminderDays: 3,
        status: "active",
        ownerType: "shared",
        ownerUserId: "user-a",
        editPermission: "creator_only",
        reminderTarget: "all_members",
        participants: [
          { userId: "user-a", email: "a@example.com", status: "accepted", amount: 195 },
          { userId: "user-b", email: "b@example.com", status: "pending", amount: 195 }
        ],
        contributions: [
          { userId: "user-a", amount: 195 },
          { userId: "user-b", amount: 195 }
        ],
        createdAt: nowIso(),
        updatedAt: nowIso()
      },
      {
        id: createId(),
        name: "牛奶配送",
        amount: 920,
        currency: "TWD",
        cycle: "monthly",
        nextBillingDate: "2026-07-10",
        category: "生活配送",
        payment: "轉帳",
        reminderDays: 5,
        status: "active",
        ownerType: "personal",
        ownerUserId: "user-a",
        editPermission: "creator_only",
        reminderTarget: "payer_only",
        participants: [
          { userId: "user-a", email: "a@example.com", status: "accepted", amount: 920 }
        ],
        contributions: [
          { userId: "user-a", amount: 920 }
        ],
        createdAt: nowIso(),
        updatedAt: nowIso()
      }
    ],
    notifications: [],
    activityLog: [],
    settings: {
      users: {
        "user-a": {
          reminderEmail: "a@example.com",
          defaultReminderDays: 3,
          emailReminderEnabled: true,
          notificationEnabled: true
        },
        "user-b": {
          reminderEmail: "b@example.com",
          defaultReminderDays: 3,
          emailReminderEnabled: true,
          notificationEnabled: true
        }
      }
    },
    emailOutbox: [],
    googleAccounts: {},
    sessions: []
  };
}

async function handleApi(context) {
  const {
    request,
    response,
    url,
    db,
    save,
    emailRuntime,
    googleRuntime,
    loginCodes,
    sessionTtlMs,
    loginCode,
    emailLoginCodesEnabled,
    devLoginCodeResponse,
    devAccountsEnabled,
    adminToken,
    reminderSchedulerEnabled,
    reminderSchedulerIntervalMs
  } = context;
  const route = `${request.method} ${url.pathname}`;

  if (route === "GET /api/login/config") {
    return sendJson(response, 200, {
      codeRequired: Boolean(loginCode || emailLoginCodesEnabled),
      codeMode: emailLoginCodesEnabled ? "email" : (loginCode ? "shared" : "none"),
      devAccountsEnabled: Boolean(devAccountsEnabled)
    });
  }

  if (route === "POST /api/login/request-code") {
    if (!emailLoginCodesEnabled) return sendJson(response, 404, { error: "email_login_codes_disabled" });
    const body = await readJson(request);
    const result = await requestEmailLoginCode(db, loginCodes, emailRuntime, String(body.email || ""), devLoginCodeResponse);
    if (result.error) return sendJson(response, result.status, { error: result.error });
    await save();
    return sendJson(response, 200, result);
  }

  if (route === "GET /api/admin/reminders/status") {
    if (!adminToken) return sendJson(response, 404, { error: "admin_reminders_disabled" });
    if (!isAdminRequest(request, adminToken)) return sendJson(response, 401, { error: "unauthorized_admin" });
    return sendJson(response, 200, {
      enabled: true,
      schedulerEnabled: Boolean(reminderSchedulerEnabled && adminToken),
      intervalMs: reminderSchedulerIntervalMs,
      email: getEmailSenderStatus(emailRuntime)
    });
  }

  if (route === "POST /api/admin/reminders/run") {
    if (!adminToken) return sendJson(response, 404, { error: "admin_reminders_disabled" });
    if (!isAdminRequest(request, adminToken)) return sendJson(response, 401, { error: "unauthorized_admin" });
    const body = await readJson(request);
    const result = await runReminderBatch(db, emailRuntime, body.today || toDateInputValue(new Date()));
    await save();
    return sendJson(response, 200, result);
  }

  if (route === "GET /api/google/oauth/callback") {
    const result = await handleGoogleOAuthCallback(db, googleRuntime, url.searchParams);
    if (result.error) return sendJson(response, result.status, { error: result.error });
    await save();
    return sendJson(response, 200, result);
  }

  if (route === "POST /api/login") {
    const body = await readJson(request);
    const email = String(body.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) return sendJson(response, 400, { error: "invalid_email" });
    if (emailLoginCodesEnabled) {
      const validation = consumeEmailLoginCode(loginCodes, email, String(body.code || ""));
      if (validation.error) return sendJson(response, validation.status, { error: validation.error });
    } else if (loginCode && String(body.code || "") !== loginCode) {
      return sendJson(response, 401, { error: "login_code_required" });
    }
    const user = ensureUserByEmail(db, email);
    const token = createSession(db, user.id, sessionTtlMs);
    await save();
    return sendJson(response, 200, { token, user });
  }

  const user = getSessionUser(request, db);
  if (!user) return sendJson(response, 401, { error: "unauthorized" });

  if (route === "POST /api/logout") {
    revokeSession(db, request);
    await save();
    return sendJson(response, 200, { ok: true });
  }

  if (route === "GET /api/state") {
    return sendJson(response, 200, buildState(db, user.id));
  }

  if (route === "GET /api/google/status") {
    return sendJson(response, 200, getGoogleStatus(db, user.id, googleRuntime));
  }

  if (route === "POST /api/google/oauth/start") {
    const result = createGoogleOAuthStart(db, user.id, googleRuntime);
    if (result.error) return sendJson(response, result.status, { error: result.error, status: getGoogleStatus(db, user.id, googleRuntime) });
    await save();
    return sendJson(response, 200, result);
  }

  if (route === "PATCH /api/settings") {
    const body = await readJson(request);
    const settings = updateUserSettings(db, user.id, body);
    await save();
    return sendJson(response, 200, { settings });
  }

  const notificationRead = url.pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (request.method === "POST" && notificationRead) {
    const result = markNotificationRead(db, user.id, notificationRead[1]);
    if (result.error) return sendJson(response, result.status, { error: result.error });
    await save();
    return sendJson(response, 200, { notification: result.notification });
  }

  if (route === "POST /api/notifications/read-all") {
    const result = markAllNotificationsRead(db, user.id);
    await save();
    return sendJson(response, 200, result);
  }

  if (route === "DELETE /api/notifications") {
    const result = clearUserNotifications(db, user.id);
    await save();
    return sendJson(response, 200, result);
  }

  if (route === "GET /api/reminders/preview") {
    const today = url.searchParams.get("today") || toDateInputValue(new Date());
    return sendJson(response, 200, { reminders: getUpcomingReminderItems(db, user.id, today) });
  }

  if (route === "POST /api/reminders/run") {
    const body = await readJson(request);
    const result = queueReminderEmails(db, user.id, body.today || toDateInputValue(new Date()));
    await save();
    return sendJson(response, 200, result);
  }

  if (route === "GET /api/email/status") {
    return sendJson(response, 200, getEmailSenderStatus(emailRuntime));
  }

  const emailSend = url.pathname.match(/^\/api\/email\/outbox\/([^/]+)\/send$/);
  if (request.method === "POST" && emailSend) {
    const result = await sendOutboxEmail(db, user.id, emailSend[1], emailRuntime);
    if (result.error) {
      await save();
      return sendJson(response, result.status, { error: result.error, outboxItem: result.outboxItem });
    }
    await save();
    return sendJson(response, 200, { outboxItem: result.outboxItem });
  }

  if (route === "POST /api/friends/request") {
    const body = await readJson(request);
    const friend = ensureUserByEmail(db, String(body.email || "").trim().toLowerCase());
    if (!friend || friend.id === user.id) return sendJson(response, 400, { error: "invalid_friend" });
    const existing = getFriendLink(db, user.id, friend.id);
    if (existing?.status === "accepted") return sendJson(response, 200, { friend: existing });
    upsertFriendPair(db, user.id, friend.id, "pending", user.id);
    logActivity(db, user.id, "friend_request", "送出好友邀請", `已邀請 ${friend.email} 成為好友。`, [user.id, friend.id]);
    await save();
    return sendJson(response, 201, { friend: getFriendLink(db, user.id, friend.id) });
  }

  const friendAction = url.pathname.match(/^\/api\/friends\/([^/]+)\/(accept|decline)$/);
  if (request.method === "POST" && friendAction) {
    const friendUserId = friendAction[1];
    const action = friendAction[2];
    const link = getFriendLink(db, user.id, friendUserId);
    if (!link || link.status !== "pending" || link.requestedByUserId === user.id) {
      return sendJson(response, 403, { error: "friend_request_not_actionable" });
    }
    upsertFriendPair(db, user.id, friendUserId, action === "accept" ? "accepted" : "declined", link.requestedByUserId);
    notify(db, link.requestedByUserId, user.id, `好友邀請已${action === "accept" ? "同意" : "拒絕"}`, `${user.email} 已${action === "accept" ? "同意" : "拒絕"}好友邀請。`, "friend_response");
    logActivity(db, user.id, "friend_response", action === "accept" ? "同意好友邀請" : "拒絕好友邀請", `${user.email} 已回覆好友邀請。`, [user.id, friendUserId]);
    await save();
    return sendJson(response, 200, { friend: getFriendLink(db, user.id, friendUserId) });
  }

  const friendDelete = url.pathname.match(/^\/api\/friends\/([^/]+)$/);
  if (request.method === "DELETE" && friendDelete) {
    const friendUserId = friendDelete[1];
    db.friends = db.friends.filter((friend) => !(
      (friend.userId === user.id && friend.friendUserId === friendUserId)
      || (friend.userId === friendUserId && friend.friendUserId === user.id)
    ));
    logActivity(db, user.id, "friend_removed", "移除好友", `${getUser(db, friendUserId)?.email || "對方"} 已從好友清單移除。`, [user.id, friendUserId]);
    await save();
    return sendJson(response, 200, { ok: true });
  }

  if (route === "POST /api/subscriptions") {
    const body = await readJson(request);
    const result = createSubscription(db, user.id, body);
    if (result.error) return sendJson(response, result.status, { error: result.error, detail: result.detail });
    await save();
    return sendJson(response, 201, { subscription: result.subscription });
  }

  if (route === "POST /api/import/subscriptions") {
    const body = await readJson(request);
    const result = importSubscriptions(db, user.id, body.items || []);
    await save();
    return sendJson(response, 200, result);
  }

  const subResponse = url.pathname.match(/^\/api\/subscriptions\/([^/]+)\/respond$/);
  if (request.method === "POST" && subResponse) {
    const body = await readJson(request);
    const result = respondToSubscription(db, user.id, subResponse[1], body.action);
    if (result.error) return sendJson(response, result.status, { error: result.error });
    await save();
    return sendJson(response, 200, { subscription: result.subscription });
  }

  const subLeave = url.pathname.match(/^\/api\/subscriptions\/([^/]+)\/leave$/);
  if (request.method === "POST" && subLeave) {
    const result = leaveSubscription(db, user.id, subLeave[1]);
    if (result.error) return sendJson(response, result.status, { error: result.error });
    await save();
    return sendJson(response, 200, { subscription: result.subscription });
  }

  const subPatch = url.pathname.match(/^\/api\/subscriptions\/([^/]+)$/);
  if (request.method === "PATCH" && subPatch) {
    const body = await readJson(request);
    const result = updateSubscription(db, user.id, subPatch[1], body);
    if (result.error) return sendJson(response, result.status, { error: result.error });
    await save();
    return sendJson(response, 200, { subscription: result.subscription });
  }

  if (request.method === "DELETE" && subPatch) {
    const result = deleteSubscription(db, user.id, subPatch[1]);
    if (result.error) return sendJson(response, result.status, { error: result.error });
    await save();
    return sendJson(response, 200, { ok: true });
  }

  return sendJson(response, 404, { error: "not_found" });
}

function buildState(db, userId) {
  const visibleSubscriptions = db.subscriptions.filter((item) => canUserAccessSubscription(item, userId));
  const subscriptionInvites = db.subscriptions.filter((item) => canUserRespondToSubscriptionInvite(item, userId));
  const visibleFriends = db.friends.filter((friend) => friend.userId === userId);
  const visibleNotifications = db.notifications.filter((notification) => notification.userId === userId);
  const visibleActivityLog = db.activityLog.filter((entry) => !entry.visibleTo?.length || entry.visibleTo.includes(userId));
  const visibleUserIds = new Set([userId]);
  [...visibleSubscriptions, ...subscriptionInvites]
    .flatMap((subscription) => getSubscriptionParticipantIds(subscription))
    .forEach((id) => visibleUserIds.add(id));
  visibleFriends.forEach((friend) => visibleUserIds.add(friend.friendUserId));
  visibleNotifications.forEach((notification) => {
    visibleUserIds.add(notification.actorUserId);
    visibleUserIds.add(notification.userId);
  });
  visibleActivityLog.forEach((entry) => {
    visibleUserIds.add(entry.actorUserId);
    (entry.visibleTo || []).forEach((id) => visibleUserIds.add(id));
  });
  return {
    user: getUser(db, userId),
    users: db.users.filter((user) => visibleUserIds.has(user.id)),
    settings: getUserSettings(db, userId),
    subscriptions: visibleSubscriptions,
    subscriptionInvites,
    friends: visibleFriends,
    notifications: visibleNotifications,
    activityLog: visibleActivityLog,
    emailOutbox: db.emailOutbox.filter((entry) => entry.userId === userId),
    googleAccount: sanitizeGoogleAccount(db, userId)
  };
}

function createSubscription(db, userId, body) {
  const ownerType = body.ownerType === "shared" ? "shared" : "personal";
  const amount = Math.round(Number(body.amount) || 0);
  if (!body.name || !amount || !body.nextBillingDate) {
    return { status: 400, error: "invalid_subscription", detail: "name, amount and nextBillingDate are required" };
  }

  const shareEmails = Array.isArray(body.shareEmails) ? body.shareEmails : [];
  const sharedUsers = ownerType === "shared"
    ? shareEmails.map((email) => findUserByEmail(db, email)).filter(Boolean)
    : [];
  const invalidUsers = sharedUsers.filter((sharedUser) => !areAcceptedFriends(db, userId, sharedUser.id));
  if (ownerType === "shared" && (!sharedUsers.length || invalidUsers.length)) {
    return { status: 403, error: "shared_members_must_be_accepted_friends" };
  }

  const participantUsers = ownerType === "shared" ? [getUser(db, userId), ...sharedUsers] : [getUser(db, userId)];
  const splitMode = ownerType === "shared" ? body.splitMode || "equal" : "single";
  const equalContributions = splitIntegerAmount(amount, participantUsers.map((participantUser) => participantUser.id));
  const equalContributionMap = new Map(equalContributions.map((entry) => [entry.userId, entry.amount]));
  const contributionMap = new Map((Array.isArray(body.contributions) ? body.contributions : [])
    .map((entry) => [entry.userId, Math.round(Number(entry.amount) || 0)]));
  const subscription = {
    id: createId(),
    name: String(body.name).trim(),
    amount,
    currency: body.currency || "TWD",
    cycle: body.cycle || "monthly",
    nextBillingDate: body.nextBillingDate,
    category: body.category || "未分類",
    payment: body.payment || "未設定",
    reminderDays: Number(body.reminderDays) || 3,
    status: body.status === "paused" ? "paused" : "active",
    note: body.note || "",
    source: body.source || "API 建立",
    ownerType,
    ownerUserId: userId,
    splitMode,
    editPermission: "creator_only",
    reminderTarget: ownerType === "shared" ? body.reminderTarget || "payer_only" : "payer_only",
    participants: participantUsers.map((participantUser) => ({
      userId: participantUser.id,
      email: participantUser.email,
      status: participantUser.id === userId ? "accepted" : "pending",
      amount: Number(splitMode === "custom" ? contributionMap.get(participantUser.id) ?? 0 : equalContributionMap.get(participantUser.id) ?? 0)
    })),
    contributions: participantUsers.map((participantUser) => ({ userId: participantUser.id, amount: Number(splitMode === "custom" ? contributionMap.get(participantUser.id) ?? 0 : equalContributionMap.get(participantUser.id) ?? 0) })),
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
  db.subscriptions.push(subscription);
  subscription.participants
    .filter((participant) => participant.userId !== userId)
    .forEach((participant) => notify(db, participant.userId, userId, `${subscription.name} 邀請你加入`, "請確認是否加入這筆共享訂閱。", "subscription_invite", subscription.id));
  logActivity(db, userId, "subscription_created", `新增訂閱：${subscription.name}`, ownerType === "shared" ? "已建立共享訂閱邀請。" : "已建立個人訂閱。", subscription.participants.map((participant) => participant.userId));
  return { subscription };
}

function importSubscriptions(db, userId, items) {
  if (!Array.isArray(items)) return { imported: [], skipped: [{ index: -1, error: "items_must_be_array" }] };
  const imported = [];
  const skipped = [];
  items.forEach((item, index) => {
    const result = createSubscription(db, userId, {
      ...item,
      source: "CSV 匯入"
    });
    if (result.error) {
      skipped.push({ index, name: item?.name || "", error: result.error, detail: result.detail || "" });
      return;
    }
    imported.push(result.subscription);
  });
  logActivity(db, userId, "csv_import", "CSV 匯入訂閱", `成功 ${imported.length} 筆，略過 ${skipped.length} 筆。`, [userId]);
  return { imported, skipped };
}

function respondToSubscription(db, userId, subscriptionId, action) {
  const subscription = getSubscription(db, subscriptionId);
  const participant = getParticipant(subscription, userId);
  if (!subscription || !participant || participant.status !== "pending") {
    return { status: 403, error: "subscription_invite_not_actionable" };
  }
  if (action !== "accept" && action !== "decline") return { status: 400, error: "invalid_action" };
  participant.status = action === "accept" ? "accepted" : "declined";
  participant.reapprovalRequired = false;
  participant.reapprovalFields = [];
  subscription.updatedAt = nowIso();
  const actionText = action === "accept" ? "同意加入" : "拒絕加入";
  getAcceptedParticipantIds(subscription)
    .filter((recipientId) => recipientId !== userId)
    .forEach((recipientId) => notify(db, recipientId, userId, `${getUser(db, userId)?.name || "使用者"}${actionText} ${subscription.name}`, `${getUser(db, userId)?.email || ""} 已${actionText}。`, `subscription_${action}`, subscription.id));
  logActivity(db, userId, "subscription_response", `${actionText}：${subscription.name}`, `成員已${actionText}這筆共享訂閱。`, getSubscriptionParticipantIds(subscription));
  return { subscription };
}

function updateSubscription(db, userId, subscriptionId, patch) {
  const subscription = getSubscription(db, subscriptionId);
  if (!subscription) return { status: 404, error: "subscription_not_found" };
  if (!canEditSubscription(subscription, userId)) return { status: 403, error: "forbidden" };

  const patchKeys = Object.keys(patch || {});
  const disallowedKeys = patchKeys.filter((key) => key !== "status");
  if (disallowedKeys.length) return { status: 403, error: "subscription_edit_disabled" };

  if (patch.status !== undefined) subscription.status = patch.status === "paused" ? "paused" : "active";
  subscription.updatedAt = nowIso();
  logActivity(db, userId, "subscription_status", `${subscription.status === "active" ? "??" : "??"}???${subscription.name}`, "????????", getSubscriptionParticipantIds(subscription));
  return { subscription };
}

function reconcileSharedSubscriptionMembers(db, subscription, actorUserId, patch) {
  if (subscription.ownerType !== "shared") return { addedUserIds: [] };
  const addedUserIds = [];
  const participants = new Map(getSubscriptionParticipants(subscription).map((participant) => [participant.userId, participant]));

  if (Array.isArray(patch.shareEmails)) {
    const requestedEmails = patch.shareEmails.map((email) => String(email || "").trim().toLowerCase()).filter(Boolean);
    const missingEmails = requestedEmails.filter((email) => !findUserByEmail(db, email));
    if (missingEmails.length) {
      return { status: 403, error: "shared_members_must_be_accepted_friends" };
    }
    const usersToAdd = requestedEmails
      .map((email) => findUserByEmail(db, email))
      .filter((user, index, list) => list.findIndex((entry) => entry.id === user.id) === index)
      .filter((user) => user.id !== subscription.ownerUserId);
    const invalidUsers = usersToAdd.filter((user) => !areAcceptedFriends(db, actorUserId, user.id));
    if (invalidUsers.length) {
      return { status: 403, error: "shared_members_must_be_accepted_friends" };
    }
    usersToAdd.forEach((user) => {
      const existing = participants.get(user.id);
      if (!existing) {
        participants.set(user.id, {
          userId: user.id,
          email: user.email,
          status: "pending",
          amount: 0
        });
        addedUserIds.push(user.id);
      } else if (existing.status === "declined" || existing.status === "left") {
        existing.status = "pending";
        existing.reapprovalRequired = false;
        existing.reapprovalFields = [];
        addedUserIds.push(user.id);
      }
    });
  }

  participants.set(subscription.ownerUserId, {
    ...(participants.get(subscription.ownerUserId) || {}),
    userId: subscription.ownerUserId,
    email: getUser(db, subscription.ownerUserId)?.email || "",
    status: "accepted"
  });

  const contributions = normalizePatchContributions(subscription, Array.from(participants.values()), patch);
  subscription.participants = Array.from(participants.values()).map((participant) => ({
    ...participant,
    amount: Number(contributions.find((entry) => entry.userId === participant.userId)?.amount) || Number(participant.amount) || 0
  }));
  subscription.contributions = contributions;
  return { addedUserIds };
}

function normalizePatchContributions(subscription, participants, patch) {
  const amount = Number(subscription.amount) || 0;
  const activeParticipants = participants.filter((participant) => participant.status !== "declined" && participant.status !== "left");
  if (patch.splitMode === "equal" || (!Array.isArray(patch.contributions) && subscription.splitMode === "equal")) {
    return splitIntegerAmount(amount, activeParticipants.map((participant) => participant.userId));
  }
  const patchMap = new Map((Array.isArray(patch.contributions) ? patch.contributions : subscription.contributions || [])
    .map((entry) => [entry.userId, Math.round(Number(entry.amount) || 0)]));
  return activeParticipants.map((participant) => ({
    userId: participant.userId,
    amount: Math.round(Number(patchMap.get(participant.userId) ?? participant.amount ?? 0))
  }));
}

function splitIntegerAmount(amount, userIds) {
  const ids = userIds.filter(Boolean);
  const total = Math.max(0, Math.round(Number(amount) || 0));
  if (!ids.length) return [];
  const base = Math.floor(total / ids.length);
  let remainder = total - base * ids.length;
  return ids.map((userId) => {
    const extra = remainder > 0 ? 1 : 0;
    remainder -= extra;
    return { userId, amount: base + extra };
  });
}

function leaveSubscription(db, userId, subscriptionId) {
  const subscription = getSubscription(db, subscriptionId);
  const participant = getParticipant(subscription, userId);
  if (!subscription || subscription.ownerType !== "shared" || !participant || participant.status !== "accepted" || subscription.ownerUserId === userId) {
    return { status: 403, error: "cannot_leave_subscription" };
  }
  participant.status = "left";
  subscription.updatedAt = nowIso();
  getAcceptedParticipantIds(subscription)
    .filter((recipientId) => recipientId !== userId)
    .forEach((recipientId) => notify(db, recipientId, userId, `${getUser(db, userId)?.name || "使用者"}退出 ${subscription.name}`, `${getUser(db, userId)?.email || ""} 已退出這筆共享訂閱。`, "subscription_left", subscription.id));
  logActivity(db, userId, "subscription_response", `退出訂閱：${subscription.name}`, "成員已退出這筆共享訂閱。", getSubscriptionParticipantIds(subscription));
  return { subscription };
}

function deleteSubscription(db, userId, subscriptionId) {
  const subscription = getSubscription(db, subscriptionId);
  if (!subscription) return { status: 404, error: "subscription_not_found" };
  if (!canEditSubscription(subscription, userId)) return { status: 403, error: "forbidden" };
  db.subscriptions = db.subscriptions.filter((item) => item.id !== subscriptionId);
  logActivity(db, userId, "subscription_deleted", `刪除訂閱：${subscription.name}`, "訂閱已刪除。", getSubscriptionParticipantIds(subscription));
  return { ok: true };
}

function updateUserSettings(db, userId, patch) {
  db.settings ||= { users: {} };
  const current = getUserSettings(db, userId);
  const next = {
    ...current,
    ...(patch.reminderEmail !== undefined ? { reminderEmail: String(patch.reminderEmail || "").trim() } : {}),
    ...(patch.defaultReminderDays !== undefined ? { defaultReminderDays: Number(patch.defaultReminderDays) || current.defaultReminderDays } : {}),
    ...(patch.emailReminderEnabled !== undefined ? { emailReminderEnabled: Boolean(patch.emailReminderEnabled) } : {}),
    ...(patch.notificationEnabled !== undefined ? { notificationEnabled: Boolean(patch.notificationEnabled) } : {})
  };
  db.settings.users[userId] = next;
  logActivity(db, userId, "settings_updated", "更新提醒設定", "提醒 Email、提前天數或通知偏好已更新。", [userId]);
  return next;
}

function getUserSettings(db, userId) {
  const user = getUser(db, userId);
  return {
    reminderEmail: user?.email || "",
    defaultReminderDays: 3,
    emailReminderEnabled: true,
    notificationEnabled: true,
    ...(db.settings?.users?.[userId] || {})
  };
}

function getUpcomingReminderItems(db, userId, todayValue) {
  const settings = getUserSettings(db, userId);
  if (!settings.emailReminderEnabled || !settings.reminderEmail) return [];
  return db.subscriptions
    .filter((subscription) => subscription.status === "active")
    .filter((subscription) => canUserAccessSubscription(subscription, userId))
    .filter((subscription) => shouldReceiveReminder(subscription, userId))
    .map((subscription) => ({
      subscription,
      days: daysUntil(todayValue, subscription.nextBillingDate),
      reminderWindow: Number(subscription.reminderDays) || Number(settings.defaultReminderDays) || 3
    }))
    .filter((entry) => entry.days >= 0 && entry.days <= entry.reminderWindow)
    .sort((a, b) => a.days - b.days)
    .map((entry) => ({
      subscriptionId: entry.subscription.id,
      name: entry.subscription.name,
      amount: entry.subscription.amount,
      currency: entry.subscription.currency,
      nextBillingDate: entry.subscription.nextBillingDate,
      daysUntilBilling: entry.days,
      reminderEmail: settings.reminderEmail
    }));
}

function queueReminderEmails(db, userId, todayValue) {
  db.emailOutbox ||= [];
  const settings = getUserSettings(db, userId);
  if (!settings.emailReminderEnabled) return { queued: [], skipped: [{ reason: "email_reminder_disabled" }] };
  if (!settings.reminderEmail) return { queued: [], skipped: [{ reason: "missing_reminder_email" }] };

  const reminders = getUpcomingReminderItems(db, userId, todayValue);
  const queued = [];
  const skipped = [];
  reminders.forEach((reminder) => {
    const eventKey = `${userId}:${reminder.subscriptionId}:${reminder.nextBillingDate}`;
    if (db.emailOutbox.some((entry) => entry.eventKey === eventKey)) {
      skipped.push({ ...reminder, reason: "duplicate" });
      return;
    }
    const entry = {
      id: createId(),
      eventKey,
      userId,
      subscriptionId: reminder.subscriptionId,
      provider: "gmail",
      status: "queued",
      to: settings.reminderEmail,
      subject: `SubPilot 提醒：${reminder.name} 即將扣款`,
      body: `${reminder.name} 將在 ${reminder.daysUntilBilling === 0 ? "今天" : `${reminder.daysUntilBilling} 天後`}扣款，金額 ${reminder.currency} ${reminder.amount}。`,
      scheduledFor: todayValue,
      createdAt: nowIso()
    };
    db.emailOutbox.unshift(entry);
    queued.push(entry);
    notify(db, userId, userId, `${reminder.name} 已排入 Email 提醒`, `提醒將寄送到 ${settings.reminderEmail}。`, "email_reminder", reminder.subscriptionId);
    logActivity(db, userId, "email_reminder", `排程 Email 提醒：${reminder.name}`, `提醒將寄送到 ${settings.reminderEmail}。`, [userId]);
  });
  return { queued, skipped };
}

async function runReminderBatch(db, emailRuntime, todayValue) {
  db.emailOutbox ||= [];
  const users = db.users || [];
  const summary = {
    today: todayValue,
    email: getEmailSenderStatus(emailRuntime),
    totals: { queued: 0, sent: 0, skipped: 0, blocked: 0, failed: 0 },
    users: []
  };

  for (const user of users) {
    const queuedResult = queueReminderEmails(db, user.id, todayValue);
    const userSummary = {
      userId: user.id,
      email: user.email,
      queued: queuedResult.queued.length,
      skipped: queuedResult.skipped.length,
      sent: 0,
      blocked: 0,
      failed: 0,
      outbox: []
    };

    for (const item of queuedResult.queued) {
      const sendResult = await sendOutboxEmail(db, user.id, item.id, emailRuntime);
      const status = sendResult.outboxItem?.status || "failed";
      userSummary.outbox.push({
        id: item.id,
        subscriptionId: item.subscriptionId,
        status,
        error: sendResult.error || sendResult.outboxItem?.lastError || ""
      });
      if (status === "sent") userSummary.sent += 1;
      else if (status === "blocked") userSummary.blocked += 1;
      else if (status === "failed") userSummary.failed += 1;
    }

    summary.totals.queued += userSummary.queued;
    summary.totals.skipped += userSummary.skipped;
    summary.totals.sent += userSummary.sent;
    summary.totals.blocked += userSummary.blocked;
    summary.totals.failed += userSummary.failed;
    summary.users.push(userSummary);
  }

  return summary;
}

async function requestEmailLoginCode(db, loginCodes, emailRuntime, emailValue, includeDevCode = false) {
  const email = String(emailValue || "").trim().toLowerCase();
  if (!email || !email.includes("@")) return { status: 400, error: "invalid_email" };

  const user = ensureUserByEmail(db, email);
  const code = String(crypto.randomInt(100000, 1000000));
  const expiresAt = Date.now() + 10 * 60 * 1000;
  loginCodes.set(email, { code, expiresAt, attempts: 0 });

  db.emailOutbox ||= [];
  const entry = {
    id: createId(),
    eventKey: `login-code:${email}:${Date.now()}`,
    userId: user.id,
    provider: "gmail",
    status: "queued",
    to: email,
    subject: "SubPilot 登入驗證碼",
    body: `你的 SubPilot 登入驗證碼是 ${code}。此驗證碼 10 分鐘內有效。`,
    scheduledFor: toDateInputValue(new Date()),
    createdAt: nowIso()
  };
  db.emailOutbox.unshift(entry);
  const sendResult = await sendOutboxEmail(db, user.id, entry.id, emailRuntime);

  return {
    requested: true,
    email,
    expiresInSeconds: 600,
    deliveryStatus: sendResult.outboxItem?.status || entry.status,
    ...(includeDevCode ? { devCode: code } : {})
  };
}

function consumeEmailLoginCode(loginCodes, email, codeValue) {
  const record = loginCodes.get(email);
  if (!record || !codeValue) return { status: 401, error: "login_code_required" };
  if (Date.now() > record.expiresAt) {
    loginCodes.delete(email);
    return { status: 401, error: "login_code_expired" };
  }
  record.attempts += 1;
  if (record.attempts > 5) {
    loginCodes.delete(email);
    return { status: 429, error: "login_code_attempts_exceeded" };
  }
  if (String(codeValue).trim() !== record.code) return { status: 401, error: "login_code_required" };
  loginCodes.delete(email);
  return {};
}

function getEmailSenderStatus(runtime = {}) {
  const mode = runtime.mode || "disabled";
  return {
    mode,
    configured: mode === "mock" || (mode === "gmail" && Boolean(runtime.gmailAccessToken)),
    provider: mode === "gmail" ? "gmail" : mode,
    canSend: mode === "mock" || (mode === "gmail" && Boolean(runtime.gmailAccessToken))
  };
}

function getGoogleStatus(db, userId, runtime = {}) {
  db.googleAccounts ||= {};
  const configured = Boolean(runtime.clientId && runtime.clientSecret && runtime.redirectUri);
  const account = db.googleAccounts[userId] || null;
  return {
    configured,
    connected: Boolean(account?.email),
    email: account?.email || "",
    connectedAt: account?.connectedAt || "",
    redirectUri: runtime.redirectUri || "",
    scopes: String(runtime.scopes || "").split(/\s+/).filter(Boolean)
  };
}

function sanitizeGoogleAccount(db, userId) {
  db.googleAccounts ||= {};
  const account = db.googleAccounts[userId];
  if (!account) return { connected: false, email: "", connectedAt: "" };
  return {
    connected: Boolean(account.email),
    email: account.email || "",
    connectedAt: account.connectedAt || "",
    expiresAt: account.expiresAt || ""
  };
}

function createGoogleOAuthStart(db, userId, runtime = {}) {
  const status = getGoogleStatus(db, userId, runtime);
  if (!status.configured) return { status: 503, error: "google_oauth_not_configured" };
  db.googleOAuthStates ||= {};
  const state = createId();
  db.googleOAuthStates[state] = {
    userId,
    createdAt: nowIso(),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString()
  };
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", runtime.clientId);
  authUrl.searchParams.set("redirect_uri", runtime.redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", runtime.scopes);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  return { authUrl: authUrl.toString(), state, status };
}

async function handleGoogleOAuthCallback(db, runtime = {}, searchParams) {
  const code = String(searchParams.get("code") || "");
  const state = String(searchParams.get("state") || "");
  if (!code || !state) return { status: 400, error: "missing_google_oauth_code_or_state" };
  if (!runtime.clientId || !runtime.clientSecret || !runtime.redirectUri) return { status: 503, error: "google_oauth_not_configured" };

  db.googleOAuthStates ||= {};
  const stateRecord = db.googleOAuthStates[state];
  if (!stateRecord) return { status: 400, error: "invalid_google_oauth_state" };
  delete db.googleOAuthStates[state];
  if (new Date(stateRecord.expiresAt).getTime() <= Date.now()) {
    return { status: 400, error: "expired_google_oauth_state" };
  }

  const tokenResponse = await runtime.fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: runtime.clientId,
      client_secret: runtime.clientSecret,
      redirect_uri: runtime.redirectUri,
      grant_type: "authorization_code"
    }).toString()
  });
  const tokenPayload = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !tokenPayload.access_token) {
    return { status: 502, error: "google_token_exchange_failed" };
  }

  const userInfoResponse = await runtime.fetchImpl("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { authorization: `Bearer ${tokenPayload.access_token}` }
  });
  const userInfo = await userInfoResponse.json().catch(() => ({}));
  if (!userInfoResponse.ok || !userInfo.email) {
    return { status: 502, error: "google_userinfo_failed" };
  }

  db.googleAccounts ||= {};
  db.googleAccounts[stateRecord.userId] = {
    email: userInfo.email,
    name: userInfo.name || "",
    accessToken: tokenPayload.access_token,
    refreshToken: tokenPayload.refresh_token || db.googleAccounts[stateRecord.userId]?.refreshToken || "",
    expiresAt: new Date(Date.now() + Number(tokenPayload.expires_in || 3600) * 1000).toISOString(),
    scope: tokenPayload.scope || runtime.scopes,
    connectedAt: nowIso()
  };
  return {
    connected: true,
    googleAccount: {
      email: userInfo.email,
      connectedAt: db.googleAccounts[stateRecord.userId].connectedAt
    }
  };
}

async function sendOutboxEmail(db, userId, outboxId, runtime = {}) {
  db.emailOutbox ||= [];
  const outboxItem = db.emailOutbox.find((entry) => entry.id === outboxId && entry.userId === userId);
  if (!outboxItem) return { status: 404, error: "outbox_item_not_found" };
  if (outboxItem.status === "sent") return { outboxItem };

  const status = getEmailSenderStatus(runtime);
  if (!status.canSend) {
    outboxItem.status = "blocked";
    outboxItem.lastError = status.mode === "gmail" ? "gmail_access_token_missing" : "email_sender_not_configured";
    outboxItem.updatedAt = nowIso();
    return { status: 503, error: outboxItem.lastError, outboxItem };
  }

  if (status.mode === "mock") {
    outboxItem.status = "sent";
    outboxItem.sentAt = nowIso();
    outboxItem.providerMessageId = `mock-${outboxItem.id}`;
    outboxItem.lastError = "";
    outboxItem.updatedAt = nowIso();
    notify(db, userId, userId, `Email 提醒已送出：${outboxItem.subject}`, `開發模式已將提醒標記為送出到 ${outboxItem.to}。`, "email_sent", outboxItem.subscriptionId);
    logActivity(db, userId, "email_sent", `送出 Email 提醒：${outboxItem.subject}`, `開發模式已送出到 ${outboxItem.to}。`, [userId]);
    return { outboxItem };
  }

  try {
    const raw = buildGmailRawMessage(outboxItem);
    const gmailResponse = await runtime.fetchImpl("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        authorization: `Bearer ${runtime.gmailAccessToken}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({ raw })
    });
    const payload = await gmailResponse.json().catch(() => ({}));
    if (!gmailResponse.ok) {
      outboxItem.status = "failed";
      outboxItem.lastError = payload.error?.message || `gmail_send_failed_${gmailResponse.status}`;
      outboxItem.updatedAt = nowIso();
      return { status: 502, error: "gmail_send_failed", outboxItem };
    }
    outboxItem.status = "sent";
    outboxItem.sentAt = nowIso();
    outboxItem.providerMessageId = payload.id || "";
    outboxItem.lastError = "";
    outboxItem.updatedAt = nowIso();
    notify(db, userId, userId, `Email 提醒已送出：${outboxItem.subject}`, `提醒已透過 Gmail API 寄送到 ${outboxItem.to}。`, "email_sent", outboxItem.subscriptionId);
    logActivity(db, userId, "email_sent", `送出 Email 提醒：${outboxItem.subject}`, `Gmail API 已送出到 ${outboxItem.to}。`, [userId]);
    return { outboxItem };
  } catch (error) {
    outboxItem.status = "failed";
    outboxItem.lastError = error.message;
    outboxItem.updatedAt = nowIso();
    return { status: 502, error: "gmail_send_failed", outboxItem };
  }
}

function buildGmailRawMessage(outboxItem) {
  const subject = Buffer.from(outboxItem.subject || "SubPilot reminder", "utf8").toString("base64");
  const message = [
    `To: ${outboxItem.to}`,
    `Subject: =?UTF-8?B?${subject}?=`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "",
    outboxItem.body || ""
  ].join("\r\n");
  return Buffer.from(message, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function shouldReceiveReminder(subscription, userId) {
  if (subscription.ownerType !== "shared") return subscription.ownerUserId === userId;
  if (subscription.reminderTarget === "all_members") return canUserAccessSubscription(subscription, userId);
  return getParticipant(subscription, userId)?.status === "accepted"
    && (subscription.contributions || []).some((entry) => entry.userId === userId && Number(entry.amount) > 0);
}

function daysUntil(todayValue, dateValue) {
  const today = parseDateOnly(todayValue);
  const target = parseDateOnly(dateValue);
  return Math.ceil((target - today) / 86400000);
}

function parseDateOnly(value) {
  const [year, month, day] = String(value).split("-").map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1);
  date.setHours(0, 0, 0, 0);
  return date;
}

function toDateInputValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getMaterialChangeLabels(before, after) {
  const checks = [
    ["name", "名稱"],
    ["amount", "金額"],
    ["cycle", "週期"],
    ["nextBillingDate", "扣款日"],
    ["splitMode", "分攤方式"],
    ["editPermission", "編輯權限"],
    ["reminderTarget", "提醒對象"]
  ];
  const labels = checks.filter(([key]) => String(before[key] ?? "") !== String(after[key] ?? "")).map(([, label]) => label);
  if (signatureSubscriptionMembers(before) !== signatureSubscriptionMembers(after)) labels.push("成員");
  if (signatureContributions(before) !== signatureContributions(after)) labels.push("分攤金額");
  return Array.from(new Set(labels));
}

function signatureSubscriptionMembers(subscription) {
  return getSubscriptionParticipants(subscription)
    .filter((participant) => participant.status !== "left")
    .map((participant) => `${participant.userId}:${participant.status}`)
    .sort()
    .join("|");
}

function signatureContributions(subscription) {
  return (subscription.contributions || [])
    .map((entry) => `${entry.userId}:${Number(entry.amount) || 0}`)
    .sort()
    .join("|");
}

async function serveStatic({ response, url, root }) {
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
}

function createSession(db, userId, ttlMs) {
  db.sessions ||= [];
  const token = createId();
  const session = {
    id: createId(),
    userId,
    tokenHash: hashToken(token),
    createdAt: nowIso(),
    expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    revokedAt: ""
  };
  db.sessions.unshift(session);
  db.sessions = db.sessions.filter((item) => !item.revokedAt && new Date(item.expiresAt).getTime() > Date.now()).slice(0, 300);
  return token;
}

function getSessionUser(request, db) {
  const header = request.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  db.sessions ||= [];
  const tokenHash = hashToken(token);
  const session = db.sessions.find((item) => item.tokenHash === tokenHash && !item.revokedAt);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    session.revokedAt = nowIso();
    return null;
  }
  return getUser(db, session.userId) || null;
}

function revokeSession(db, request) {
  const header = request.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return false;
  db.sessions ||= [];
  const tokenHash = hashToken(token);
  const session = db.sessions.find((item) => item.tokenHash === tokenHash && !item.revokedAt);
  if (!session) return false;
  session.revokedAt = nowIso();
  return true;
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function isAdminRequest(request, adminToken) {
  const headerToken = request.headers["x-subpilot-admin-token"];
  const bearer = request.headers.authorization?.startsWith("Bearer ") ? request.headers.authorization.slice(7) : "";
  return Boolean(adminToken && (headerToken === adminToken || bearer === adminToken));
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function ensureUserByEmail(db, email) {
  if (!email || !email.includes("@")) return null;
  const existing = findUserByEmail(db, email);
  if (existing) return existing;
  const user = { id: createUserId(email), name: email.split("@")[0], email };
  db.users.push(user);
  return user;
}

function findUserByEmail(db, email) {
  return db.users.find((user) => user.email.toLowerCase() === String(email || "").toLowerCase());
}

function getUser(db, userId) {
  return db.users.find((user) => user.id === userId);
}

function getSubscription(db, subscriptionId) {
  return db.subscriptions.find((subscription) => subscription.id === subscriptionId);
}

function getSubscriptionParticipants(subscription = {}) {
  return subscription.participants || [];
}

function getParticipant(subscription, userId) {
  return getSubscriptionParticipants(subscription).find((participant) => participant.userId === userId);
}

function getSubscriptionParticipantIds(subscription) {
  return getSubscriptionParticipants(subscription).map((participant) => participant.userId);
}

function getAcceptedParticipantIds(subscription) {
  return getSubscriptionParticipants(subscription)
    .filter((participant) => participant.status === "accepted")
    .map((participant) => participant.userId);
}

function canUserAccessSubscription(subscription, userId) {
  if (subscription.ownerType !== "shared") return subscription.ownerUserId === userId;
  if (subscription.ownerUserId === userId) return getParticipant(subscription, userId)?.status !== "left";
  return getParticipant(subscription, userId)?.status === "accepted";
}

function canUserRespondToSubscriptionInvite(subscription, userId) {
  return subscription?.ownerType === "shared" && getParticipant(subscription, userId)?.status === "pending";
}

function canEditSubscription(subscription, userId) {
  if (subscription.ownerType !== "shared") return subscription.ownerUserId === userId;
  return subscription.ownerUserId === userId;
}

function areAcceptedFriends(db, userId, friendUserId) {
  return getFriendLink(db, userId, friendUserId)?.status === "accepted"
    && getFriendLink(db, friendUserId, userId)?.status === "accepted";
}

function getFriendLink(db, userId, friendUserId) {
  return db.friends.find((friend) => friend.userId === userId && friend.friendUserId === friendUserId);
}

function upsertFriendPair(db, userId, friendUserId, status, requestedByUserId) {
  const pairs = [[userId, friendUserId], [friendUserId, userId]];
  pairs.forEach(([ownerId, targetId]) => {
    const existing = getFriendLink(db, ownerId, targetId);
    if (existing) {
      existing.status = status;
      existing.requestedByUserId = requestedByUserId;
      existing.respondedAt = status === "pending" ? "" : nowIso();
    } else {
      db.friends.push({ id: createId(), userId: ownerId, friendUserId: targetId, requestedByUserId, status, createdAt: nowIso(), respondedAt: status === "pending" ? "" : nowIso() });
    }
  });
}

function notify(db, userId, actorUserId, title, body, type, subscriptionId = "") {
  if (getUserSettings(db, userId).notificationEnabled === false) return;
  db.notifications.unshift({
    id: createId(),
    userId,
    actorUserId,
    subscriptionId,
    type,
    title,
    body,
    createdAt: nowIso(),
    readAt: ""
  });
  db.notifications = db.notifications.slice(0, 200);
}

function markNotificationRead(db, userId, notificationId) {
  const notification = db.notifications.find((item) => item.id === notificationId && item.userId === userId);
  if (!notification) return { status: 404, error: "notification_not_found" };
  notification.readAt ||= nowIso();
  return { notification };
}

function markAllNotificationsRead(db, userId) {
  const now = nowIso();
  let updated = 0;
  db.notifications.forEach((notification) => {
    if (notification.userId !== userId || notification.readAt) return;
    notification.readAt = now;
    updated += 1;
  });
  return { updated };
}

function clearUserNotifications(db, userId) {
  const before = db.notifications.length;
  db.notifications = db.notifications.filter((notification) => notification.userId !== userId);
  return { removed: before - db.notifications.length };
}

function logActivity(db, actorUserId, type, title, body, visibleTo = []) {
  db.activityLog.unshift({
    id: createId(),
    actorUserId,
    type,
    title,
    body,
    visibleTo: Array.from(new Set(visibleTo.filter(Boolean))),
    createdAt: nowIso()
  });
  db.activityLog = db.activityLog.slice(0, 300);
}

function createUserId(email) {
  return `user-${String(email).replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()}`;
}

function createId() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] || "")) {
  const { server } = await createSubpilotServer();
  const port = Number(process.env.PORT || 4173);
  server.listen(port, "127.0.0.1", () => {
    console.log(`SubPilot server running at http://127.0.0.1:${port}`);
  });
}
