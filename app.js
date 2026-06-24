const storageKey = "subpilot.subscriptions.v1";
const settingsKey = "subpilot.settings.v1";
const usersKey = "subpilot.users.v1";
const groupsKey = "subpilot.groups.v1";
const friendsKey = "subpilot.friends.v1";
const currentUserKey = "subpilot.currentUser.v1";
const sentGmailKey = "subpilot.sentGmail.v1";
const groupInvitesKey = "subpilot.groupInvites.v1";
const notificationsKey = "subpilot.notifications.v1";
const activityLogKey = "subpilot.activityLog.v1";
const apiTokenKey = "subpilot.apiToken.v1";

const today = new Date();
today.setHours(0, 0, 0, 0);

const sampleUsers = [
  {
    id: "user-a",
    name: "A 使用者",
    email: "a@example.com"
  },
  {
    id: "user-b",
    name: "B 使用者",
    email: "b@example.com"
  }
];

const sampleGroups = [
  {
    id: "group-home",
    name: "朋友共享",
    ownerUserId: "user-a",
    memberIds: ["user-a"]
  }
];

const sampleGroupInvites = [
  {
    id: "invite-b-home",
    groupId: "group-home",
    inviterUserId: "user-a",
    inviteeEmail: "b@example.com",
    inviteeUserId: "user-b",
    status: "pending",
    createdAt: "2026-06-20T00:00:00.000Z"
  }
];

const sampleFriends = [
  {
    id: "friend-a-b",
    userId: "user-a",
    friendUserId: "user-b",
    requestedByUserId: "user-a",
    status: "accepted",
    createdAt: "2026-06-20T00:00:00.000Z"
  },
  {
    id: "friend-b-a",
    userId: "user-b",
    friendUserId: "user-a",
    requestedByUserId: "user-a",
    status: "accepted",
    createdAt: "2026-06-20T00:00:00.000Z"
  }
];

const sampleSubscriptions = [
  {
    id: createId(),
    name: "Netflix Premium",
    amount: 390,
    currency: "TWD",
    cycle: "monthly",
    nextBillingDate: addDays(today, 5),
    category: "影音娛樂",
    payment: "信用卡",
    reminderDays: 3,
    status: "active",
    note: "朋友共享方案",
    source: "手動建立",
    ownerType: "shared",
    ownerUserId: "user-a",
    groupId: "group-home",
    payerUserId: "user-a",
    splitMode: "equal",
    editPermission: "creator_only",
    reminderTarget: "all_members",
    participants: [
      {
        userId: "user-a",
        email: "a@example.com",
        status: "accepted",
        amount: 195
      },
      {
        userId: "user-b",
        email: "b@example.com",
        status: "pending",
        amount: 195
      }
    ],
    contributions: [
      {
        userId: "user-a",
        amount: 195
      },
      {
        userId: "user-b",
        amount: 195
      }
    ]
  },
  {
    id: createId(),
    name: "牛奶配送",
    amount: 920,
    currency: "TWD",
    cycle: "monthly",
    nextBillingDate: addDays(today, 12),
    category: "生活配送",
    payment: "轉帳",
    reminderDays: 5,
    status: "active",
    note: "每週二、五配送",
    source: "手動建立",
    ownerType: "personal",
    ownerUserId: "user-a",
    groupId: "",
    payerUserId: "user-a",
    reminderTarget: "payer_only"
  },
  {
    id: createId(),
    name: "Notion Plus",
    amount: 320,
    currency: "TWD",
    cycle: "monthly",
    nextBillingDate: addDays(today, 23),
    category: "軟體工具",
    payment: "信用卡",
    reminderDays: 3,
    status: "active",
    note: "工作筆記",
    source: "Email 候選",
    ownerType: "personal",
    ownerUserId: "user-a",
    groupId: "",
    payerUserId: "user-a",
    reminderTarget: "payer_only"
  },
  {
    id: createId(),
    name: "健身房會員",
    amount: 1280,
    currency: "TWD",
    cycle: "monthly",
    nextBillingDate: addDays(today, 2),
    category: "健身健康",
    payment: "信用卡",
    reminderDays: 3,
    status: "active",
    note: "可提前 7 天暫停",
    source: "手動建立",
    ownerType: "personal",
    ownerUserId: "user-b",
    groupId: "",
    payerUserId: "user-b",
    reminderTarget: "payer_only"
  }
];

let users = loadUsers();
let groups = loadGroups();
let friends = loadFriends();
let groupInvites = loadGroupInvites();
let currentUserId = loadCurrentUserId();
let subscriptions = loadSubscriptions();
let settings = loadSettings();
let sentGmailLog = loadSentGmailLog();
let notifications = loadNotifications();
let activityLog = loadActivityLog();
let emailOutbox = [];
let importWarnings = [];
let apiSession = {
  token: readSessionValue(apiTokenKey),
  online: false,
  lastSyncAt: "",
  lastError: ""
};
let loginConfig = {
  loaded: false,
  codeRequired: false,
  codeMode: "none",
  devAccountsEnabled: true
};
let googleStatus = {
  configured: false,
  connected: false,
  email: "",
  scopes: []
};
let activeFilter = "all";
let expandedSubscriptionId = "";
let expandedFriendId = "";
let wizardStep = 1;

const elements = {
  loginScreen: document.getElementById("loginScreen"),
  appShell: document.getElementById("appShell"),
  loginForm: document.getElementById("loginForm"),
  loginEmailInput: document.getElementById("loginEmailInput"),
  loginCodeField: document.getElementById("loginCodeField"),
  loginCodeInput: document.getElementById("loginCodeInput"),
  requestLoginCodeButton: document.getElementById("requestLoginCodeButton"),
  loginStatus: document.getElementById("loginStatus"),
  devLoginPanel: document.getElementById("devLoginPanel"),
  devLoginButtons: document.querySelectorAll("[data-dev-login]"),
  navItems: document.querySelectorAll(".nav-item"),
  viewTitle: document.getElementById("viewTitle"),
  accountName: document.getElementById("accountName"),
  accountEmail: document.getElementById("accountEmail"),
  logoutButton: document.getElementById("logoutButton"),
  views: {
    dashboard: document.getElementById("dashboardView"),
    subscriptions: document.getElementById("subscriptionsView"),
    history: document.getElementById("historyView"),
    invites: document.getElementById("invitesView"),
    friends: document.getElementById("friendsView"),
    import: document.getElementById("importView"),
    settings: document.getElementById("settingsView")
  },
  monthlyTotal: document.getElementById("monthlyTotal"),
  annualTotal: document.getElementById("annualTotal"),
  activeCount: document.getElementById("activeCount"),
  weekDue: document.getElementById("weekDue"),
  weekDueCount: document.getElementById("weekDueCount"),
  reviewCount: document.getElementById("reviewCount"),
  dueTimeline: document.getElementById("dueTimeline"),
  categoryBreakdown: document.getElementById("categoryBreakdown"),
  notificationSummary: document.getElementById("notificationSummary"),
  notificationList: document.getElementById("notificationList"),
  markAllNotificationsButton: document.getElementById("markAllNotificationsButton"),
  clearNotificationsButton: document.getElementById("clearNotificationsButton"),
  subscriptionList: document.getElementById("subscriptionList"),
  historyList: document.getElementById("historyList"),
  subscriptionInviteList: document.getElementById("subscriptionInviteList"),
  friendEmailInput: document.getElementById("friendEmailInput"),
  addFriendButton: document.getElementById("addFriendButton"),
  friendList: document.getElementById("friendList"),
  filters: document.querySelectorAll(".filter"),
  dialog: document.getElementById("subscriptionDialog"),
  form: document.getElementById("subscriptionForm"),
  wizardSteps: document.querySelectorAll(".wizard-step"),
  wizardDots: document.querySelectorAll("[data-step-dot]"),
  wizardBackButton: document.getElementById("wizardBackButton"),
  wizardNextButton: document.getElementById("wizardNextButton"),
  dialogTitle: document.getElementById("dialogTitle"),
  deleteButton: document.getElementById("deleteButton"),
  closeDialogButton: document.getElementById("closeDialogButton"),
  cancelDialogButton: document.getElementById("cancelDialogButton"),
  quickAddButton: document.getElementById("quickAddButton"),
  importText: document.getElementById("importText"),
  parseImportButton: document.getElementById("parseImportButton"),
  loadExampleButton: document.getElementById("loadExampleButton"),
  exportCsvButton: document.getElementById("exportCsvButton"),
  downloadCsvButton: document.getElementById("downloadCsvButton"),
  candidateList: document.getElementById("candidateList"),
  reminderEmailInput: document.getElementById("reminderEmailInput"),
  currencySelect: document.getElementById("currencySelect"),
  defaultReminderDays: document.getElementById("defaultReminderDays"),
  emailReminderToggle: document.getElementById("emailReminderToggle"),
  notificationToggle: document.getElementById("notificationToggle"),
  googleConnectionSummary: document.getElementById("googleConnectionSummary"),
  connectGoogleButton: document.getElementById("connectGoogleButton"),
  saveReminderSettingsButton: document.getElementById("saveReminderSettingsButton"),
  queueReminderEmailsButton: document.getElementById("queueReminderEmailsButton"),
  reminderPreviewSummary: document.getElementById("reminderPreviewSummary"),
  reminderPreviewList: document.getElementById("reminderPreviewList"),
  emailOutboxSummary: document.getElementById("emailOutboxSummary"),
  emailOutboxList: document.getElementById("emailOutboxList"),
  incomingInviteList: document.getElementById("incomingInviteList"),
  shareGroupList: document.getElementById("shareGroupList"),
  accountSummary: document.getElementById("accountSummary")
};

const formFields = {
  id: document.getElementById("subscriptionId"),
  name: document.getElementById("nameInput"),
  amount: document.getElementById("amountInput"),
  cycle: document.getElementById("cycleInput"),
  nextBillingDate: document.getElementById("nextBillingInput"),
  category: document.getElementById("categoryInput"),
  payment: document.getElementById("paymentInput"),
  reminderDays: document.getElementById("reminderInput"),
  status: document.getElementById("statusInput"),
  ownerType: document.getElementById("ownerTypeInput"),
  group: document.getElementById("groupInput"),
  groupField: document.getElementById("groupField"),
  newGroupName: document.getElementById("newGroupNameInput"),
  newGroupField: document.getElementById("newGroupField"),
  shareWith: document.getElementById("shareWithInput"),
  shareWithField: document.getElementById("shareWithField"),
  friendPicker: document.getElementById("friendPicker"),
  splitMode: document.getElementById("splitModeInput"),
  contributionList: document.getElementById("contributionList"),
  splitStatus: document.getElementById("splitStatus"),
  reminderTarget: document.getElementById("reminderTargetInput"),
  note: document.getElementById("noteInput")
};

elements.loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  loginWithEmail(elements.loginEmailInput.value, elements.loginCodeInput.value);
});

elements.requestLoginCodeButton.addEventListener("click", requestLoginCodeForEmail);

elements.devLoginButtons.forEach((button) => {
  button.addEventListener("click", () => loginWithEmail(button.dataset.devLogin));
});

elements.logoutButton.addEventListener("click", () => {
  void logoutCurrentUser();
});

elements.navItems.forEach((item) => {
  item.addEventListener("click", () => switchView(item.dataset.view));
});

elements.filters.forEach((button) => {
  button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    elements.filters.forEach((filter) => filter.classList.toggle("is-active", filter === button));
    renderSubscriptions();
  });
});

elements.quickAddButton.addEventListener("click", () => openDialog());
elements.closeDialogButton.addEventListener("click", () => elements.dialog.close());
elements.cancelDialogButton.addEventListener("click", () => elements.dialog.close());
elements.wizardBackButton.addEventListener("click", () => setWizardStep(wizardStep - 1));
elements.wizardNextButton.addEventListener("click", () => setWizardStep(wizardStep + 1));
elements.wizardDots.forEach((dot) => {
  dot.addEventListener("click", () => setWizardStep(Number(dot.dataset.stepDot)));
});

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  saveSubscriptionFromForm();
});

formFields.ownerType.addEventListener("change", () => {
  updateOwnershipControls();
});
formFields.group.addEventListener("change", () => {
  updateOwnershipControls();
});
formFields.newGroupName.addEventListener("input", () => updateOwnershipControls());
formFields.shareWith.addEventListener("input", () => renderContributionControls());
formFields.splitMode.addEventListener("change", () => renderContributionControls());
formFields.amount.addEventListener("input", () => renderContributionControls());

elements.deleteButton.addEventListener("click", () => {
  const id = formFields.id.value;
  if (!id) return;
  const item = subscriptions.find((subscription) => subscription.id === id);
  if (!window.confirm(`確定要刪除「${item?.name || "這筆訂閱"}」嗎？這個動作無法復原。`)) return;
  if (hasApiSession()) {
    void apiWriteAndSync(`/api/subscriptions/${id}`, { method: "DELETE" })
      .then(() => {
        elements.dialog.close();
      })
      .catch((error) => {
        apiSession.lastError = error.message;
      });
    return;
  }
  if (item) {
    logActivity(
      "subscription_deleted",
      `刪除訂閱：${item.name}`,
      "這筆訂閱已從清單移除。",
      getActivityRecipientsForSubscription(item)
    );
  }
  subscriptions = subscriptions.filter((item) => item.id !== id);
  persistSubscriptions();
  elements.dialog.close();
  render();
});

elements.parseImportButton.addEventListener("click", () => {
  const candidates = parseCsvImport(elements.importText.value);
  renderCandidates(candidates);
});

elements.loadExampleButton.addEventListener("click", () => {
  elements.importText.value = buildCsvTemplate();
});

elements.exportCsvButton.addEventListener("click", () => {
  elements.importText.value = buildCsvExport(getVisibleSubscriptions());
});

elements.downloadCsvButton.addEventListener("click", () => {
  const csv = elements.importText.value.trim() ? elements.importText.value : buildCsvExport(getVisibleSubscriptions());
  downloadTextFile(csv, `subpilot-${getCurrentUser().id}.csv`, "text/csv;charset=utf-8");
});

elements.currencySelect.addEventListener("change", saveSettings);
elements.defaultReminderDays.addEventListener("change", saveSettings);
elements.emailReminderToggle.addEventListener("change", saveSettings);
elements.notificationToggle.addEventListener("change", saveSettings);
elements.connectGoogleButton.addEventListener("click", connectGoogleAccount);
elements.markAllNotificationsButton.addEventListener("click", markAllNotificationsRead);
elements.clearNotificationsButton.addEventListener("click", clearCurrentUserNotifications);
elements.reminderEmailInput.addEventListener("input", saveSettings);
elements.saveReminderSettingsButton.addEventListener("click", saveSettings);
elements.queueReminderEmailsButton.addEventListener("click", queueReminderEmailsForCurrentUser);
elements.addFriendButton.addEventListener("click", () => addFriendByEmail(elements.friendEmailInput.value));
elements.friendEmailInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  addFriendByEmail(elements.friendEmailInput.value);
});

renderLoginConfig();
void loadLoginConfig();
renderAuthState();

function switchView(viewName) {
  elements.navItems.forEach((item) => item.classList.toggle("is-active", item.dataset.view === viewName));
  Object.entries(elements.views).forEach(([key, view]) => view.classList.toggle("is-active", key === viewName));
  elements.viewTitle.textContent = {
    dashboard: "總覽",
    subscriptions: "訂閱",
    history: "暫停/歷史",
    friends: "好友",
    import: "匯入",
    settings: "設定"
  }[viewName];
  if (viewName === "invites") elements.viewTitle.textContent = "邀請";
}

function renderAuthState() {
  const isLoggedIn = Boolean(currentUserId && getCurrentUser());
  elements.loginScreen.classList.toggle("is-hidden", isLoggedIn);
  elements.appShell.classList.toggle("is-hidden", !isLoggedIn);
  if (!isLoggedIn) return;

  const user = getCurrentUser();
  elements.accountName.textContent = user.name;
  elements.accountEmail.textContent = user.email;
  populateGroupSelect();
  applySettingsToForm();
  render();
}

function setWizardStep(step) {
  wizardStep = Math.min(4, Math.max(1, step));
  elements.wizardSteps.forEach((section) => section.classList.toggle("is-active", Number(section.dataset.step) === wizardStep));
  elements.wizardDots.forEach((dot) => dot.classList.toggle("is-active", Number(dot.dataset.stepDot) === wizardStep));
  elements.wizardBackButton.classList.toggle("is-hidden", wizardStep === 1);
  elements.wizardNextButton.classList.toggle("is-hidden", wizardStep === 4);
  document.getElementById("saveSubscriptionButton").classList.toggle("is-hidden", wizardStep !== 4);
  if (wizardStep === 3) renderContributionControls();
}

async function loadLoginConfig() {
  if (!canUseBackendApi()) return;
  try {
    const response = await fetch("/api/login/config");
    if (!response.ok) throw new Error(`Login config failed: ${response.status}`);
    const payload = await response.json();
    loginConfig = {
      loaded: true,
      codeRequired: Boolean(payload.codeRequired),
      codeMode: payload.codeMode || "none",
      devAccountsEnabled: payload.devAccountsEnabled !== false
    };
    renderLoginConfig();
  } catch {
    loginConfig = { loaded: false, codeRequired: false, codeMode: "none", devAccountsEnabled: true };
    renderLoginConfig();
  }
}

function renderLoginConfig() {
  elements.loginCodeField?.classList.toggle("is-hidden", !loginConfig.codeRequired);
  elements.requestLoginCodeButton?.classList.toggle("is-hidden", loginConfig.codeMode !== "email");
  if (!loginConfig.codeRequired && elements.loginCodeInput) elements.loginCodeInput.value = "";
  elements.devLoginPanel?.classList.toggle("is-hidden", !loginConfig.devAccountsEnabled);
}

function loginWithEmail(emailValue, codeValue = "") {
  void loginWithEmailFlow(emailValue, codeValue);
}

async function requestLoginCodeForEmail() {
  const email = elements.loginEmailInput.value.trim().toLowerCase();
  if (!email) {
    setLoginStatus("請先輸入 Email。");
    return;
  }
  try {
    const response = await fetch("/api/login/request-code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `request_code_failed_${response.status}`);
    if (payload.devCode) elements.loginCodeInput.value = payload.devCode;
    const deliveryText = {
      sent: "已寄出",
      queued: "已排程",
      blocked: "尚未設定寄送服務",
      failed: "寄送失敗"
    }[payload.deliveryStatus] || payload.deliveryStatus || "已建立";
    setLoginStatus(`登入驗證碼${deliveryText}，10 分鐘內有效。`);
  } catch (error) {
    setLoginStatus(`無法建立登入驗證碼：${error.message}`);
  }
}

async function loginWithEmailFlow(emailValue, codeValue = "") {
  const email = emailValue.trim().toLowerCase();
  if (!email) return;

  setLoginStatus("");
  if (canUseBackendApi()) {
    const started = await startApiSession(email, codeValue);
    if (started) {
      elements.loginEmailInput.value = "";
      elements.loginCodeInput.value = "";
      return;
    }
    if (apiSession.lastError.startsWith("login_code_")) {
      currentUserId = "";
      localStorage.removeItem(currentUserKey);
      writeSessionValue(apiTokenKey, "");
      renderAuthState();
      const message = {
        login_code_required: "此環境需要登入驗證碼，請輸入正確驗證碼。",
        login_code_expired: "登入驗證碼已過期，請重新寄送。",
        login_code_attempts_exceeded: "登入驗證碼嘗試次數過多，請重新寄送。"
      }[apiSession.lastError] || "登入驗證碼無效，請重新確認。";
      setLoginStatus(message);
      return;
    }
  }

  let user = users.find((item) => item.email.toLowerCase() === email);
  if (!user) {
    user = {
      id: createUserId(email),
      name: email.split("@")[0],
      email
    };
    users.push(user);
    persistUsers();
  }
  currentUserId = user.id;
  localStorage.setItem(currentUserKey, currentUserId);
  elements.loginEmailInput.value = "";
  elements.loginCodeInput.value = "";
  renderAuthState();
}

async function logoutCurrentUser() {
  const token = apiSession.token;
  if (hasApiSession() && token) {
    await fetch("/api/logout", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`
      },
      body: JSON.stringify({})
    }).catch(() => {});
  }
  currentUserId = "";
  localStorage.removeItem(currentUserKey);
  apiSession = { token: "", online: false, lastSyncAt: "", lastError: "" };
  writeSessionValue(apiTokenKey, "");
  elements.accountSummary.innerHTML = "";
  elements.accountName.textContent = "";
  elements.accountEmail.textContent = "";
  renderAuthState();
}

async function startApiSession(email, codeValue = "") {
  if (!canUseBackendApi()) return false;
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, code: String(codeValue || "") })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `API login failed: ${response.status}`);
    apiSession = {
      token: payload.token,
      online: true,
      lastSyncAt: new Date().toISOString(),
      lastError: ""
    };
    writeSessionValue(apiTokenKey, payload.token);
    await syncStateFromApi();
    void refreshGoogleStatus();
    return true;
  } catch (error) {
    apiSession = {
      ...apiSession,
      online: false,
      lastError: error.message || "API sync failed"
    };
    renderAuthState();
    return false;
  }
}

function setLoginStatus(message) {
  if (!elements.loginStatus) return;
  elements.loginStatus.textContent = message;
}

async function syncStateFromApi() {
  if (!apiSession.token || !canUseBackendApi()) return false;
  const response = await fetch("/api/state", {
    headers: { authorization: `Bearer ${apiSession.token}` }
  });
  if (!response.ok) throw new Error(`API state failed: ${response.status}`);
  const state = await response.json();
  hydrateStateFromApi(state);
  apiSession.online = true;
  apiSession.lastSyncAt = new Date().toISOString();
  apiSession.lastError = "";
  renderAuthState();
  return true;
}

function hydrateStateFromApi(state) {
  users = mergeUsers(users, state.users || [state.user].filter(Boolean));
  currentUserId = state.user.id;
  localStorage.setItem(currentUserKey, currentUserId);
  subscriptions = mergeSubscriptionsForCurrentUser(state.subscriptions || [], state.subscriptionInvites || []);
  friends = state.friends || [];
  notifications = state.notifications || [];
  activityLog = state.activityLog || [];
  emailOutbox = state.emailOutbox || [];
  if (state.googleAccount) {
    googleStatus = {
      ...googleStatus,
      connected: Boolean(state.googleAccount.connected),
      email: state.googleAccount.email || "",
      connectedAt: state.googleAccount.connectedAt || ""
    };
  }
  settings = {
    ...settings,
    users: {
      ...(settings.users || {}),
      [currentUserId]: state.settings || {}
    }
  };
}

function mergeUsers(existingUsers, incomingUsers) {
  const byId = new Map(existingUsers.map((user) => [user.id, user]));
  incomingUsers.filter(Boolean).forEach((user) => {
    byId.set(user.id, { ...(byId.get(user.id) || {}), ...user });
  });
  return Array.from(byId.values());
}

function mergeSubscriptionsForCurrentUser(visibleItems, inviteItems) {
  const nextById = new Map();
  [...visibleItems, ...inviteItems].forEach((item) => nextById.set(item.id, normalizeSubscription(item)));
  subscriptions
    .filter((item) => !canUserAccessSubscription(item, currentUserId) && !canUserRespondToSubscriptionInvite(item, currentUserId) && !canUserSeeHistorySubscription(item, currentUserId))
    .forEach((item) => nextById.set(item.id, item));
  return Array.from(nextById.values());
}

function canUseBackendApi() {
  return typeof fetch === "function" && typeof location !== "undefined" && /^https?:$/.test(location.protocol);
}

function hasApiSession() {
  return Boolean(apiSession.online && apiSession.token && canUseBackendApi());
}

async function apiRequest(path, options = {}) {
  if (!hasApiSession()) throw new Error("API session is not available");
  const response = await fetch(path, {
    ...options,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiSession.token}`,
      ...(options.headers || {})
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `API request failed: ${response.status}`);
  }
  return payload;
}

async function apiWriteAndSync(path, options = {}) {
  const payload = await apiRequest(path, options);
  await syncStateFromApi();
  return payload;
}

function createGroupInvite(groupId, emailValue) {
  const email = emailValue.trim().toLowerCase();
  const group = getGroup(groupId);
  if (!email || !group || group.ownerUserId !== currentUserId) return;

  let invitee = users.find((user) => user.email.toLowerCase() === email);
  if (!invitee) {
    invitee = {
      id: createUserId(email),
      name: email.split("@")[0],
      email
    };
    users.push(invitee);
    persistUsers();
  }

  if (group.memberIds.includes(invitee.id)) return;

  const existing = groupInvites.find((invite) => invite.groupId === groupId && invite.inviteeUserId === invitee.id && invite.status === "pending");
  if (!existing) {
    groupInvites.push({
      id: createId(),
      groupId,
      inviterUserId: currentUserId,
      inviteeEmail: email,
      inviteeUserId: invitee.id,
      status: "pending",
      createdAt: new Date().toISOString()
    });
    persistGroupInvites();
  }

  render();
}

function acceptGroupInvite(inviteId) {
  const invite = groupInvites.find((entry) => entry.id === inviteId && entry.inviteeUserId === currentUserId);
  if (!invite || invite.status !== "pending") return;
  const group = getGroup(invite.groupId);
  if (!group) return;

  invite.status = "accepted";
  invite.respondedAt = new Date().toISOString();
  if (!group.memberIds.includes(currentUserId)) {
    group.memberIds.push(currentUserId);
  }
  persistGroups();
  persistGroupInvites();
  populateGroupSelect();
  render();
}

function declineGroupInvite(inviteId) {
  const invite = groupInvites.find((entry) => entry.id === inviteId && entry.inviteeUserId === currentUserId);
  if (!invite || invite.status !== "pending") return;
  invite.status = "declined";
  invite.respondedAt = new Date().toISOString();
  persistGroupInvites();
  render();
}

function render() {
  renderAccountContext();
  renderDashboard();
  renderNotifications();
  renderSubscriptions();
  renderHistory();
  renderInvites();
  renderFriends();
  renderShareManager();
  renderReminderPreview();
  renderEmailOutbox();
  renderGoogleConnection();
}

function renderNotifications() {
  if (!elements.notificationList) return;
  const userSettings = getCurrentUserSettings();
  if (!userSettings.notificationEnabled) {
    elements.notificationSummary.textContent = "通知已關閉";
    elements.markAllNotificationsButton.disabled = true;
    elements.clearNotificationsButton.disabled = true;
    elements.notificationList.className = "candidate-list empty-state";
    elements.notificationList.textContent = "你已在設定中關閉共享狀態通知。";
    return;
  }

  const list = notifications
    .filter((notification) => notification.userId === currentUserId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const unreadCount = list.filter((notification) => !notification.readAt).length;
  elements.notificationSummary.textContent = unreadCount ? `${unreadCount} 則未讀` : "最近通知";
  elements.markAllNotificationsButton.disabled = !unreadCount;
  elements.clearNotificationsButton.disabled = !list.length;
  elements.notificationList.className = "candidate-list";
  elements.notificationList.innerHTML = list.length
    ? list.slice(0, 5).map(renderNotificationItem).join("")
    : `<div class="empty-state">目前沒有共享狀態通知。</div>`;

  elements.notificationList.querySelectorAll("[data-mark-notification]").forEach((button) => {
    button.addEventListener("click", () => markNotificationRead(button.dataset.markNotification));
  });
}

function renderNotificationItem(notification) {
  const created = new Date(notification.createdAt);
  const dateText = Number.isNaN(created.getTime()) ? "" : created.toLocaleDateString("zh-TW", { month: "2-digit", day: "2-digit" });
  return `
    <article class="candidate-item${notification.readAt ? "" : " is-unread"}">
      <div>
        <p class="item-title">${escapeHtml(notification.title)}</p>
        <p class="item-meta">${escapeHtml(notification.body)}${dateText ? ` · ${dateText}` : ""}</p>
      </div>
      <div class="subscription-actions">
        <div class="badge">${notification.readAt ? "已讀" : "新通知"}</div>
        ${notification.readAt ? "" : `<button class="secondary-action compact-action" data-mark-notification="${notification.id}" type="button">標為已讀</button>`}
      </div>
    </article>
  `;
}

async function markNotificationRead(notificationId) {
  if (hasApiSession()) {
    try {
      await apiWriteAndSync(`/api/notifications/${notificationId}/read`, { method: "POST", body: JSON.stringify({}) });
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  notifications = notifications.map((notification) => (
    notification.id === notificationId && notification.userId === currentUserId
      ? { ...notification, readAt: new Date().toISOString() }
      : notification
  ));
  persistNotifications();
  renderNotifications();
}

async function markAllNotificationsRead() {
  if (hasApiSession()) {
    try {
      await apiWriteAndSync("/api/notifications/read-all", { method: "POST", body: JSON.stringify({}) });
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  const now = new Date().toISOString();
  notifications = notifications.map((notification) => (
    notification.userId === currentUserId && !notification.readAt
      ? { ...notification, readAt: now }
      : notification
  ));
  persistNotifications();
  renderNotifications();
}

async function clearCurrentUserNotifications() {
  if (hasApiSession()) {
    try {
      await apiWriteAndSync("/api/notifications", { method: "DELETE", body: JSON.stringify({}) });
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  notifications = notifications.filter((notification) => notification.userId !== currentUserId);
  persistNotifications();
  renderNotifications();
}

function renderActivityLog() {
  if (!elements.activityLogList) return;
  const visible = activityLog
    .filter((entry) => !entry.visibleTo?.length || entry.visibleTo.includes(currentUserId))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  elements.activitySummary.textContent = visible.length ? `${Math.min(visible.length, 6)} 筆近期事件` : "尚無紀錄";
  elements.activityLogList.className = visible.length ? "candidate-list" : "candidate-list empty-state";
  elements.activityLogList.innerHTML = visible.length
    ? visible.slice(0, 6).map(renderActivityLogItem).join("")
    : "目前沒有可查看的活動紀錄。";
}

function renderActivityLogItem(entry) {
  const actor = getUser(entry.actorUserId);
  const created = new Date(entry.createdAt);
  const dateText = Number.isNaN(created.getTime()) ? "" : created.toLocaleString("zh-TW", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  return `
    <article class="candidate-item">
      <div>
        <p class="item-title">${escapeHtml(entry.title)}</p>
        <p class="item-meta">${escapeHtml(entry.body || "")}${actor ? ` · ${escapeHtml(actor.email)}` : ""}${dateText ? ` · ${dateText}` : ""}</p>
      </div>
      <div class="badge">${escapeHtml(activityTypeLabel(entry.type))}</div>
    </article>
  `;
}

function activityTypeLabel(type) {
  return {
    subscription_created: "新增",
    subscription_updated: "修改",
    subscription_deleted: "刪除",
    subscription_status: "狀態",
    subscription_response: "回覆",
    friend_response: "好友",
    csv_import: "匯入"
  }[type] || "紀錄";
}

function logActivity(type, title, body = "", visibleTo = []) {
  const normalizedVisibleTo = Array.from(new Set([currentUserId, ...visibleTo].filter(Boolean)));
  activityLog = [{
    id: createId(),
    type,
    title,
    body,
    actorUserId: currentUserId,
    visibleTo: normalizedVisibleTo,
    createdAt: new Date().toISOString()
  }, ...activityLog].slice(0, 200);
  persistActivityLog();
}

function renderAccountContext() {
  const user = getCurrentUser();
  const friendCount = getCurrentFriends().length;
  const sharedCount = subscriptions.filter((item) => item.ownerType === "shared" && canUserAccessSubscription(item, currentUserId)).length;
  const syncText = apiSession.online ? "後端同步" : "本機模式";
  elements.accountSummary.innerHTML = `
    <strong>${escapeHtml(user.name)}</strong>
    <span>${escapeHtml(user.email)} · ${syncText} · 好友 ${friendCount} 位 · 共同訂閱 ${sharedCount} 筆</span>
  `;
}

function renderShareManager() {
  if (elements.incomingInviteList) elements.incomingInviteList.innerHTML = "";
  if (elements.shareGroupList) elements.shareGroupList.innerHTML = "";
}

function renderIncomingInvites(container) {
  if (!container) return;
  const invites = groupInvites.filter((invite) => invite.inviteeUserId === currentUserId && invite.status === "pending");
  container.innerHTML = invites.length
    ? invites.map(renderIncomingInvite).join("")
    : `<div class="empty-state">目前沒有等待你同意的共享邀請</div>`;

  container.querySelectorAll("[data-accept-invite]").forEach((button) => {
    button.addEventListener("click", () => acceptGroupInvite(button.dataset.acceptInvite));
  });
  container.querySelectorAll("[data-decline-invite]").forEach((button) => {
    button.addEventListener("click", () => declineGroupInvite(button.dataset.declineInvite));
  });
}

function renderIncomingInvite(invite) {
  const group = getGroup(invite.groupId);
  const inviter = getUser(invite.inviterUserId);
  return `
    <article class="candidate-item">
      <div>
        <p class="item-title">邀請加入 ${escapeHtml(group?.name || "共享分類")}</p>
        <p class="item-meta">${escapeHtml(inviter?.email || "未知使用者")} 邀請你共享訂閱</p>
      </div>
      <div class="subscription-actions">
        <button class="secondary-action" data-decline-invite="${invite.id}" type="button">拒絕</button>
        <button class="primary-action" data-accept-invite="${invite.id}" type="button">接受</button>
      </div>
    </article>
  `;
}

function renderShareGroups(container) {
  if (!container) return;
  const visibleGroups = groups.filter((group) => group.ownerUserId === currentUserId || group.memberIds.includes(currentUserId));
  container.innerHTML = visibleGroups.length
    ? visibleGroups.map(renderShareGroup).join("")
    : `<div class="empty-state">尚未建立或加入任何共享分類</div>`;

  container.querySelectorAll("[data-invite-group]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = container.querySelector(`[data-invite-email="${button.dataset.inviteGroup}"]`);
      createGroupInvite(button.dataset.inviteGroup, input.value);
    });
  });
}

function renderShareGroup(group) {
  const members = group.memberIds.map(getUser).filter(Boolean);
  const pendingInvites = groupInvites.filter((invite) => invite.groupId === group.id && invite.status === "pending");
  const isOwner = group.ownerUserId === currentUserId;
  return `
    <article class="share-card">
      <div>
        <p class="item-title">${escapeHtml(group.name)}</p>
        <p class="item-meta">已同意成員：${members.map((member) => member.email).join("、") || "無"}</p>
        <p class="item-meta">待同意：${pendingInvites.map((invite) => invite.inviteeEmail).join("、") || "無"}</p>
      </div>
      ${isOwner ? `
        <div class="invite-row">
          <input data-invite-email="${group.id}" type="email" placeholder="輸入對方 Email" />
          <button class="primary-action" data-invite-group="${group.id}" type="button">邀請</button>
        </div>
      ` : ""}
    </article>
  `;
}

function renderDashboard() {
  const active = getVisibleSubscriptions().filter((item) => item.status === "active");
  const monthlyTotal = active.reduce((sum, item) => sum + toMonthlyAmount(item), 0);
  const annualTotal = monthlyTotal * 12;
  const dueInWeek = active.filter((item) => daysUntil(item.nextBillingDate) <= 7 && daysUntil(item.nextBillingDate) >= 0);
  const dueInThirtyDays = active
    .filter((item) => daysUntil(item.nextBillingDate) <= 30 && daysUntil(item.nextBillingDate) >= 0)
    .sort((a, b) => new Date(a.nextBillingDate) - new Date(b.nextBillingDate));
  const needsReview = active.filter((item) => {
    const days = daysUntil(item.nextBillingDate);
    return item.note.includes("試用") || item.note.includes("暫停") || days <= item.reminderDays;
  });

  elements.monthlyTotal.textContent = formatMoney(monthlyTotal);
  elements.annualTotal.textContent = formatMoney(annualTotal);
  elements.activeCount.textContent = `${active.length} 個目前可見項目`;
  elements.weekDue.textContent = formatMoney(dueInWeek.reduce((sum, item) => sum + Number(item.amount), 0));
  elements.weekDueCount.textContent = `${dueInWeek.length} 筆即將扣款`;
  elements.reviewCount.textContent = needsReview.length;

  elements.dueTimeline.innerHTML = dueInThirtyDays.length
    ? dueInThirtyDays.map(renderTimelineItem).join("")
    : `<div class="empty-state">未來 30 天沒有扣款</div>`;

  renderCategories(active, monthlyTotal);
}

function renderCategories(active, monthlyTotal) {
  const categories = active.reduce((acc, item) => {
    acc[item.category] = (acc[item.category] || 0) + toMonthlyAmount(item);
    return acc;
  }, {});
  const entries = Object.entries(categories).sort((a, b) => b[1] - a[1]);

  elements.categoryBreakdown.innerHTML = entries.length
    ? entries
        .map(([category, amount]) => {
          const percentage = monthlyTotal ? Math.round((amount / monthlyTotal) * 100) : 0;
          return `
            <div class="category-item">
              <div>
                <p class="item-title">${escapeHtml(category)}</p>
                <p class="item-meta">約占 ${percentage}%</p>
              </div>
              <div class="price">${formatMoney(amount)}</div>
            </div>
          `;
        })
        .join("")
    : `<div class="empty-state">尚未建立啟用中的訂閱</div>`;
}

function renderTimelineItem(item) {
  const days = daysUntil(item.nextBillingDate);
  const dueText = days === 0 ? "今天扣款" : `${days} 天後扣款`;
  const shouldRemind = days <= item.reminderDays;
  const userSettings = getCurrentUserSettings();
  const emailReady = userSettings.emailReminderEnabled && userSettings.reminderEmail && shouldReceiveReminder(item, currentUserId);
  return `
    <article class="timeline-item">
      <div>
        <p class="item-title">${escapeHtml(item.name)}</p>
        <p class="item-meta">${formatDate(item.nextBillingDate)} · ${escapeHtml(item.category)} · ${escapeHtml(item.payment || "未設定付款方式")} · ${escapeHtml(getOwnershipLabel(item))}</p>
      </div>
      <div class="price">
        ${formatMoney(item.amount)}
        <div class="badge">${shouldRemind && emailReady ? "Email 提醒中" : dueText}</div>
      </div>
    </article>
  `;
}

function renderReminderPreview() {
  const reminders = getUpcomingReminderItems();
  const userSettings = getCurrentUserSettings();
  const hasEmail = Boolean(userSettings.reminderEmail);
  const enabled = userSettings.emailReminderEnabled;

  if (!enabled) {
    elements.reminderPreviewSummary.textContent = "Email 提醒已關閉";
    elements.reminderPreviewList.className = "candidate-list empty-state";
    elements.reminderPreviewList.textContent = "開啟 Email 提醒後，這裡會顯示即將寄送的提醒。";
    return;
  }

  if (!hasEmail) {
    elements.reminderPreviewSummary.textContent = "尚未設定 Email";
    elements.reminderPreviewList.className = "candidate-list empty-state";
    elements.reminderPreviewList.textContent = "填入提醒 Email 後，系統會依訂閱扣款日列出提醒。";
    return;
  }

  elements.reminderPreviewSummary.textContent = `寄送到 ${userSettings.reminderEmail}`;
  elements.reminderPreviewList.className = "candidate-list";
  elements.reminderPreviewList.innerHTML = reminders.length
    ? reminders.map(renderReminderPreviewItem).join("")
    : `<div class="empty-state">目前沒有符合提前 ${userSettings.defaultReminderDays} 天提醒的訂閱。</div>`;

  elements.reminderPreviewList.querySelectorAll("[data-gmail-compose]").forEach((link) => {
    link.addEventListener("click", () => recordGmailCompose(link.dataset.gmailCompose));
  });
}

function renderReminderPreviewItem(item) {
  const userSettings = getCurrentUserSettings();
  const days = daysUntil(item.nextBillingDate);
  const gmailUrl = buildGmailComposeUrl(item, userSettings);
  const hasSentLog = sentGmailLog.some((entry) => entry.userId === currentUserId && entry.subscriptionId === item.id);
  return `
    <article class="candidate-item">
      <div>
        <p class="item-title">${escapeHtml(item.name)}</p>
        <p class="item-meta">${days === 0 ? "今天扣款" : `${days} 天後扣款`} · ${formatDate(item.nextBillingDate)} · ${formatMoney(item.amount)} · ${escapeHtml(getOwnershipLabel(item))}${hasSentLog ? " · 已開啟 Gmail" : ""}</p>
      </div>
      <a class="primary-action mail-action" href="${gmailUrl}" target="_blank" rel="noopener" data-gmail-compose="${item.id}">開啟 Gmail</a>
    </article>
  `;
}

function renderEmailOutbox() {
  if (!elements.emailOutboxList) return;
  const items = emailOutbox
    .filter((entry) => entry.userId === currentUserId)
    .sort((a, b) => new Date(b.createdAt || b.updatedAt || 0) - new Date(a.createdAt || a.updatedAt || 0));

  elements.emailOutboxSummary.textContent = hasApiSession()
    ? `${items.length} 封排程信`
    : "啟動後端後可查看寄送狀態";
  elements.emailOutboxList.className = items.length ? "candidate-list" : "candidate-list empty-state";
  elements.emailOutboxList.innerHTML = items.length
    ? items.map(renderEmailOutboxItem).join("")
    : "目前沒有後端排程信件。";

  elements.emailOutboxList.querySelectorAll("[data-send-email]").forEach((button) => {
    button.addEventListener("click", () => sendEmailOutboxItem(button.dataset.sendEmail));
  });
}

function renderEmailOutboxItem(item) {
  const statusText = {
    queued: "待送出",
    sent: "已送出",
    blocked: "未設定寄送",
    failed: "寄送失敗"
  }[item.status] || item.status || "待送出";
  const canSend = hasApiSession() && item.status !== "sent";
  const sentText = item.sentAt ? ` · ${formatDate(item.sentAt)}` : "";
  const errorText = item.lastError ? ` · ${escapeHtml(item.lastError)}` : "";
  return `
    <article class="candidate-item">
      <div>
        <p class="item-title">${escapeHtml(item.subject || "SubPilot Email 提醒")}</p>
        <p class="item-meta">${escapeHtml(item.to || "")} · ${statusText}${sentText}${errorText}</p>
      </div>
      ${canSend ? `<button class="primary-action mail-action" data-send-email="${item.id}" type="button">送出</button>` : `<div class="badge">${statusText}</div>`}
    </article>
  `;
}

async function refreshGoogleStatus() {
  if (!hasApiSession()) {
    googleStatus = { configured: false, connected: false, email: "", scopes: [] };
    renderGoogleConnection();
    return;
  }
  try {
    googleStatus = await apiRequest("/api/google/status");
  } catch (error) {
    googleStatus = { configured: false, connected: false, email: "", scopes: [], error: error.message };
  }
  renderGoogleConnection();
}

function renderGoogleConnection() {
  if (!elements.googleConnectionSummary) return;
  if (!hasApiSession()) {
    elements.googleConnectionSummary.textContent = "登入後可檢查 Google / Gmail 連線。";
    elements.connectGoogleButton.disabled = true;
    return;
  }
  if (googleStatus.connected) {
    elements.googleConnectionSummary.textContent = `已連線 ${googleStatus.email}`;
    elements.connectGoogleButton.disabled = false;
    elements.connectGoogleButton.textContent = "重新連線";
    return;
  }
  if (googleStatus.configured) {
    elements.googleConnectionSummary.textContent = "Google OAuth 已設定，可開始連線。";
    elements.connectGoogleButton.disabled = false;
    elements.connectGoogleButton.textContent = "連線 Google";
    return;
  }
  elements.googleConnectionSummary.textContent = "尚未設定 Google OAuth 憑證，暫時使用 Email/mock 模式。";
  elements.connectGoogleButton.disabled = true;
  elements.connectGoogleButton.textContent = "連線 Google";
}

async function connectGoogleAccount() {
  if (!hasApiSession()) return;
  try {
    const result = await apiRequest("/api/google/oauth/start", {
      method: "POST",
      body: JSON.stringify({})
    });
    window.open(result.authUrl, "_blank", "noopener");
    elements.googleConnectionSummary.textContent = "已開啟 Google 授權頁。";
  } catch (error) {
    await refreshGoogleStatus();
    elements.googleConnectionSummary.textContent = error.message === "google_oauth_not_configured"
      ? "尚未設定 Google OAuth 憑證。"
      : `無法開始 Google 連線：${error.message}`;
  }
}

async function sendEmailOutboxItem(outboxId) {
  if (!hasApiSession()) return;
  try {
    await apiWriteAndSync(`/api/email/outbox/${outboxId}/send`, {
      method: "POST",
      body: JSON.stringify({})
    });
  } catch (error) {
    apiSession.lastError = error.message;
    await syncStateFromApi().catch(() => {});
    render();
  }
}

async function queueReminderEmailsForCurrentUser() {
  if (!hasApiSession()) {
    elements.emailOutboxSummary.textContent = "需要啟動後端才能建立提醒排程";
    return;
  }
  try {
    const result = await apiRequest("/api/reminders/run", {
      method: "POST",
      body: JSON.stringify({})
    });
    await syncStateFromApi();
    const queued = result.queued?.length || 0;
    const skipped = result.skipped?.length || 0;
    elements.emailOutboxSummary.textContent = queued
      ? `已建立 ${queued} 封提醒`
      : `沒有新增提醒，略過 ${skipped} 筆`;
  } catch (error) {
    apiSession.lastError = error.message;
    elements.emailOutboxSummary.textContent = `建立提醒失敗：${error.message}`;
  }
}

function renderSubscriptions() {
  const list = getVisibleSubscriptions()
    .filter((item) => item.status === "active")
    .filter((item) => activeFilter === "all" || item.status === activeFilter)
    .sort((a, b) => new Date(a.nextBillingDate) - new Date(b.nextBillingDate));

  elements.subscriptionList.innerHTML = list.length
    ? renderSubscriptionGroups(list)
    : `<div class="empty-state">目前沒有符合篩選的訂閱</div>`;

  elements.subscriptionList.querySelectorAll("[data-view-detail]").forEach((item) => {
    item.addEventListener("click", () => {
      toggleSubscriptionDetails(item.dataset.viewDetail);
    });
    item.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      toggleSubscriptionDetails(item.dataset.viewDetail);
    });
  });

  elements.subscriptionList.querySelectorAll("[data-toggle]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const item = subscriptions.find((subscription) => subscription.id === button.dataset.toggle);
      toggleSubscriptionStatus(item);
    });
  });

  elements.subscriptionList.querySelectorAll("[data-leave-subscription]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      leaveSubscription(button.dataset.leaveSubscription);
    });
  });

  elements.subscriptionList.querySelectorAll("[data-delete-subscription]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      deleteSubscriptionById(button.dataset.deleteSubscription);
    });
  });
}

function renderHistory() {
  if (!elements.historyList) return;
  const list = subscriptions
    .filter((item) => canUserSeeHistorySubscription(item, currentUserId))
    .sort((a, b) => new Date(b.nextBillingDate) - new Date(a.nextBillingDate));

  elements.historyList.innerHTML = list.length
    ? renderSubscriptionGroups(list)
    : `<div class="empty-state">目前沒有暫停或歷史訂閱。</div>`;

  elements.historyList.querySelectorAll("[data-view-detail]").forEach((item) => {
    item.addEventListener("click", () => toggleHistoryDetails(item.dataset.viewDetail));
    item.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      toggleHistoryDetails(item.dataset.viewDetail);
    });
  });

  elements.historyList.querySelectorAll("[data-toggle]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const item = subscriptions.find((subscription) => subscription.id === button.dataset.toggle);
      toggleSubscriptionStatus(item);
    });
  });

  elements.historyList.querySelectorAll("[data-leave-subscription]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      leaveSubscription(button.dataset.leaveSubscription);
    });
  });

  elements.historyList.querySelectorAll("[data-delete-subscription]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      deleteSubscriptionById(button.dataset.deleteSubscription);
    });
  });
}

function renderFriends() {
  renderFriendList();
}

function renderInvites() {
  renderSubscriptionInvites();
}

function renderSubscriptionInvites() {
  if (!elements.subscriptionInviteList) return;
  const invites = subscriptions.filter((item) => canUserRespondToSubscriptionInvite(item, currentUserId));
  elements.subscriptionInviteList.innerHTML = invites.length
    ? invites.map(renderSubscriptionInvite).join("")
    : `<div class="empty-state">目前沒有等待你同意的團體訂閱邀請。</div>`;

  elements.subscriptionInviteList.querySelectorAll("[data-accept-subscription]").forEach((button) => {
    button.addEventListener("click", () => acceptSubscriptionInvite(button.dataset.acceptSubscription));
  });
  elements.subscriptionInviteList.querySelectorAll("[data-decline-subscription]").forEach((button) => {
    button.addEventListener("click", () => declineSubscriptionInvite(button.dataset.declineSubscription));
  });
}

function renderSubscriptionInvite(item) {
  const owner = getUser(item.ownerUserId);
  const participant = getParticipant(item, currentUserId);
  const contribution = participant?.amount || 0;
  const reasonText = participant?.reapprovalRequired
    ? `重新同意：${(participant.reapprovalFields || []).join("、") || "訂閱條件已變更"}`
    : "新共享邀請";
  return `
    <article class="candidate-item">
      <div>
        <p class="item-title">${escapeHtml(item.name)}</p>
        <p class="item-meta">${escapeHtml(owner?.email || "未知使用者")} 邀請你加入 · ${escapeHtml(reasonText)} · 你的分攤 ${formatMoney(contribution)} · ${formatMoney(item.amount)}</p>
      </div>
      <div class="subscription-actions">
        <button class="secondary-action" data-decline-subscription="${item.id}" type="button">拒絕</button>
        <button class="primary-action" data-accept-subscription="${item.id}" type="button">同意加入</button>
      </div>
    </article>
  `;
}

function renderFriendList() {
  if (!elements.friendList) return;
  const friendRecords = getFriendRecords();
  elements.friendList.innerHTML = friendRecords.length
    ? friendRecords.map(renderFriendItem).join("")
    : `<div class="empty-state">尚未建立好友。輸入對方 Email 後，就能在新增團體訂閱時直接勾選。</div>`;

  elements.friendList.querySelectorAll("[data-remove-friend]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      removeFriend(button.dataset.removeFriend);
    });
  });

  elements.friendList.querySelectorAll("[data-accept-friend]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      acceptFriendRequest(button.dataset.acceptFriend);
    });
  });

  elements.friendList.querySelectorAll("[data-decline-friend]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      declineFriendRequest(button.dataset.declineFriend);
    });
  });
}

function renderFriendItem(record) {
  const isIncoming = record.link.status === "pending" && record.link.requestedByUserId !== currentUserId;
  const statusText = {
    accepted: `???? ${record.sharedItems.length} ?`,
    pending: isIncoming ? "????????" : "???????",
    declined: record.link.requestedByUserId === currentUserId ? "?????????" : "????????"
  }[record.link.status] || "???????";
  return `
    <article class="candidate-item friend-item${record.link.status === "pending" ? " is-pending" : ""}${record.link.status === "declined" ? " is-declined" : ""}">
      <div>
        <p class="item-title">${escapeHtml(record.user.name)}</p>
        <p class="item-meta">${escapeHtml(record.user.email)} ? ${escapeHtml(statusText)}</p>
      </div>
      <div class="subscription-actions">
        ${isIncoming ? `<button class="secondary-action" data-decline-friend="${record.user.id}" type="button">??</button><button class="primary-action" data-accept-friend="${record.user.id}" type="button">??</button>` : ""}
        <button class="danger-action" data-remove-friend="${record.user.id}" type="button">${record.link.status === "accepted" ? "????" : "????"}</button>
      </div>
    </article>
  `;
}

function renderFriendDetails(record) {
  if (!record.sharedItems.length) {
    return `<div class="empty-state">目前沒有與這位好友共同訂閱的項目。</div>`;
  }
  return `
    <div class="friend-subscription-list">
      ${record.sharedItems.map((item) => `
        <div class="friend-subscription-row">
          <strong>${escapeHtml(item.name)}</strong>
          <span>${escapeHtml(participantStatusLabel(getParticipantStatus(item, record.user.id)))} · ${formatMoney(item.amount)} · ${formatDate(item.nextBillingDate)}</span>
        </div>
      `).join("")}
    </div>
  `;
}

function toggleFriendDetails(friendUserId) {
  expandedFriendId = expandedFriendId === friendUserId ? "" : friendUserId;
  renderFriendList();
}

function renderSubscriptionShareList() {
  if (!elements.subscriptionShareList) return;
  const sharedItems = subscriptions
    .filter((item) => item.ownerType === "shared")
    .filter((item) => canUserAccessSubscription(item, currentUserId) || canUserRespondToSubscriptionInvite(item, currentUserId) || canUserSeeHistorySubscription(item, currentUserId))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));

  elements.subscriptionShareList.innerHTML = sharedItems.length
    ? sharedItems.map(renderSubscriptionShareItem).join("")
    : `<div class="empty-state">目前沒有共同訂閱紀錄。</div>`;
}

function renderSubscriptionShareItem(item) {
  const participants = getSubscriptionParticipants(item)
    .map((participant) => {
      const user = getUser(participant.userId);
      return `${user?.name || participant.email || "未知使用者"} ${participantStatusLabel(participant.status)}`;
    })
    .join("、");
  const editorText = item.editPermission === "all_members" ? "已同意成員可編輯" : "只有建立者可編輯";
  return `
    <article class="candidate-item">
      <div>
        <p class="item-title">${escapeHtml(item.name)}</p>
        <p class="item-meta">${escapeHtml(editorText)} · ${escapeHtml(participants || "尚無成員")}</p>
      </div>
      <div class="badge">${item.status === "paused" ? "暫停/歷史" : "團體訂閱"}</div>
    </article>
  `;
}

function participantStatusLabel(status) {
  return {
    accepted: "已同意",
    pending: "待同意",
    declined: "已拒絕",
    left: "已退出"
  }[status] || "待同意";
}

function renderSubscriptionGroups(list) {
  const personal = list.filter((item) => item.ownerType !== "shared");
  const shared = list.filter((item) => item.ownerType === "shared");
  return [
    renderSubscriptionGroup("個人訂閱", "只屬於目前使用者", personal),
    renderSubscriptionGroup("團體訂閱", "已同意的共享好友可查看", shared)
  ].filter(Boolean).join("");
}

function renderSubscriptionGroup(title, description, list) {
  if (!list.length) return "";
  return `
    <section class="subscription-group">
      <div class="group-heading">
        <h3>${title}</h3>
        <span>${list.length} 筆 · ${description}</span>
      </div>
      ${list.map(renderSubscriptionItem).join("")}
    </section>
  `;
}

function renderSubscriptionItem(item) {
  const isExpanded = expandedSubscriptionId === item.id;
  const canManage = canManageSubscription(item);
  const canLeave = canLeaveSubscription(item);
  const cycleLabel = {
    monthly: "每月",
    yearly: "每年",
    weekly: "每週",
    custom: "每 30 天"
  }[item.cycle];
  return `
    <article class="subscription-item${isExpanded ? " is-expanded" : ""}" data-view-detail="${item.id}" tabindex="0" role="button" aria-expanded="${isExpanded}" aria-label="${isExpanded ? "收合" : "展開"} ${escapeHtml(item.name)} 詳細資訊">
      <div class="subscription-summary">
        <p class="item-title">${escapeHtml(item.name)}</p>
        <p class="item-meta">${cycleLabel} · 下次 ${formatDate(item.nextBillingDate)} · ${escapeHtml(item.category)} · ${escapeHtml(getOwnershipLabel(item))} · ${escapeHtml(item.source)}</p>
      </div>
      <div class="price">${formatMoney(item.amount)}</div>
      <div class="subscription-actions">
        <span class="expand-indicator" aria-hidden="true">${isExpanded ? "收合" : "詳情"}</span>
        ${canLeave ? `<button class="secondary-action" data-leave-subscription="${item.id}" type="button">&#36864;&#20986;</button>` : ""}
        <button class="secondary-action" data-toggle="${item.id}" type="button" ${canManage ? "" : "disabled"}>${item.status === "active" ? "&#26283;&#20572;" : "&#24674;&#24489;"}</button>
        ${canManage ? `<button class="danger-action" data-delete-subscription="${item.id}" type="button">&#21034;&#38500;</button>` : ""}
      </div>
      <div class="inline-detail${isExpanded ? " is-open" : ""}">
        ${isExpanded ? renderDetailFields(item) : ""}
      </div>
    </article>
  `;
}

function toggleSubscriptionDetails(subscriptionId) {
  expandedSubscriptionId = expandedSubscriptionId === subscriptionId ? "" : subscriptionId;
  renderSubscriptions();
}

function toggleHistoryDetails(subscriptionId) {
  expandedSubscriptionId = expandedSubscriptionId === subscriptionId ? "" : subscriptionId;
  renderHistory();
}

async function toggleSubscriptionStatus(item) {
  if (!item || !canManageSubscription(item)) return;
  if (hasApiSession()) {
    try {
      await apiWriteAndSync(`/api/subscriptions/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: item.status === "active" ? "paused" : "active" })
      });
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  item.status = item.status === "active" ? "paused" : "active";
  logActivity(
    "subscription_status",
    `${item.status === "active" ? "恢復" : "暫停"}訂閱：${item.name}`,
    item.status === "active" ? "這筆訂閱已移回啟用清單。" : "這筆訂閱已移到暫停/歷史。",
    getActivityRecipientsForSubscription(item)
  );
  persistSubscriptions();
  render();
}

async function deleteSubscriptionById(subscriptionId) {
  const item = subscriptions.find((subscription) => subscription.id === subscriptionId);
  if (!item || !canManageSubscription(item)) return;
  if (!window.confirm(`確定要刪除「${item.name}」嗎？這個動作無法復原。`)) return;
  if (hasApiSession()) {
    try {
      await apiWriteAndSync(`/api/subscriptions/${subscriptionId}`, { method: "DELETE" });
      expandedSubscriptionId = "";
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  logActivity("subscription_deleted", `刪除訂閱：${item.name}`, "訂閱已從清單刪除。", getActivityRecipientsForSubscription(item));
  subscriptions = subscriptions.filter((subscription) => subscription.id !== subscriptionId);
  expandedSubscriptionId = "";
  persistSubscriptions();
  render();
}

function renderDetailFields(item) {
  const group = getGroup(item.groupId);
  const payer = getUser(item.payerUserId);
  const ownerText = item.ownerType === "shared" ? "團體訂閱" : "個人訂閱";
  const reminderText = item.ownerType === "shared" && item.reminderTarget === "all_members" ? "提醒所有成員" : "只提醒付款者";
  const splitSummary = renderContributionSummary(item);
  const consentSummary = renderGroupConsentSummary(item);
  const fields = [
    ["金額", formatMoney(item.amount)],
    ["週期", cycleToLabel(item.cycle)],
    ["下次扣款日", item.nextBillingDate],
    ["類別", item.category],
    ["付款方式", item.payment || "未設定"],
    ["歸屬", ownerText],
    ["共享分類", item.ownerType === "shared" ? group?.name || "未設定" : "無"],
    ["主要付款者", payer?.name || "未設定"],
    ["付款分攤", splitSummary],
    ["成員同意狀態", consentSummary],
    ["提醒天數", `${item.reminderDays} 天前`],
    ["提醒對象", reminderText],
    ["資料來源", item.source || "未設定"],
    ["狀態", item.status === "active" ? "啟用" : "暫停"]
  ];

  return [
    `<div class="detail-grid">`,
    ...fields.map(([label, value]) => renderDetailField(label, value)),
    renderDetailField("備註", item.note || "無", true),
    `</div>`
  ].join("");
}

function renderContributionSummary(item) {
  const contributions = normalizeContributions(item);
  if (item.ownerType !== "shared") return `${getUser(item.ownerUserId)?.name || "目前使用者"} ${formatMoney(item.amount)}`;
  const total = contributions.reduce((sum, entry) => sum + Number(entry.amount), 0);
  const diff = Math.round((Number(item.amount) - total) * 100) / 100;
  const lines = contributions
    .map((entry) => `${getUser(entry.userId)?.name || "未知使用者"} ${formatMoney(entry.amount)}`)
    .join("、");
  if (diff > 0) return `${lines}；還差 ${formatMoney(diff)}`;
  if (diff < 0) return `${lines}；超出 ${formatMoney(Math.abs(diff))}`;
  return `${lines}；已分攤完成`;
}

function renderGroupConsentSummary(item) {
  if (item.ownerType !== "shared") return "個人訂閱不需同意";
  return getSubscriptionParticipants(item)
    .map((participant) => {
      const user = getUser(participant.userId);
      return `${user?.name || participant.email || "未知使用者"} ${participantStatusLabel(participant.status)}`;
    })
    .join("、") || "尚無成員";
}

function renderDetailField(label, value, isWide = false) {
  return `
    <div class="detail-field${isWide ? " is-wide" : ""}">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </div>
  `;
}

function renderCandidates(candidates) {
  const warningHtml = importWarnings.length
    ? `<div class="import-warning">${importWarnings.map((warning) => `<p>${escapeHtml(warning)}</p>`).join("")}</div>`
    : "";
  if (!candidates.length) {
    elements.candidateList.className = "candidate-list empty-state";
    elements.candidateList.innerHTML = `${warningHtml || "沒有找到可匯入的 CSV 資料，請確認至少包含名稱、金額、下次扣款日。"}`;
    return;
  }

  elements.candidateList.className = "candidate-list";
  elements.candidateList.innerHTML = warningHtml + candidates
    .map((candidate, index) => {
      const warnings = candidate.importWarnings?.length
        ? `<p class="item-meta warning-text">${candidate.importWarnings.map(escapeHtml).join("、")}</p>`
        : "";
      return `
        <article class="candidate-item">
          <div>
            <p class="item-title">${escapeHtml(candidate.name)}</p>
            <p class="item-meta">${formatMoney(candidate.amount)} · ${formatDate(candidate.nextBillingDate)} · ${escapeHtml(candidate.category)} · ${escapeHtml(getOwnershipLabel(candidate))}</p>
            ${warnings}
          </div>
          <button class="primary-action" data-accept-candidate="${index}" type="button">加入</button>
        </article>
      `;
    })
    .join("");

  elements.candidateList.querySelectorAll("[data-accept-candidate]").forEach((button) => {
    button.addEventListener("click", async () => {
      const candidate = candidates[Number(button.dataset.acceptCandidate)];
      if (hasApiSession()) {
        button.disabled = true;
        try {
          const result = await apiWriteAndSync("/api/import/subscriptions", {
            method: "POST",
            body: JSON.stringify({ items: [candidateToApiImportPayload(candidate)] })
          });
          if (!result.imported?.length) {
            const reason = result.skipped?.[0]?.error || "匯入失敗";
            button.textContent = "匯入失敗";
            importWarnings.push(`${candidate.name} 未匯入：${reason}`);
            renderCandidates(candidates);
            return;
          }
          button.textContent = "已加入";
          return;
        } catch (error) {
          apiSession.lastError = error.message;
          button.textContent = "匯入失敗";
          button.disabled = false;
          return;
        }
      }
      subscriptions.push({
        ...candidate,
        importWarnings: undefined,
        id: createId(),
        currency: settings.currency,
        source: "CSV 匯入"
      });
      logActivity("csv_import", `匯入訂閱：${candidate.name}`, candidate.importWarnings?.join("、") || "已從 CSV 匯入。", getActivityRecipientsForSubscription(candidate));
      persistSubscriptions();
      render();
      button.textContent = "已加入";
      button.disabled = true;
    });
  });
}

function candidateToApiImportPayload(candidate) {
  const shareEmails = candidate.ownerType === "shared"
    ? getSubscriptionParticipants(candidate)
        .filter((participant) => participant.userId !== currentUserId)
        .map((participant) => participant.email || getUser(participant.userId)?.email)
        .filter(Boolean)
    : [];
  return {
    name: candidate.name,
    amount: candidate.amount,
    currency: candidate.currency || settings.currency,
    cycle: candidate.cycle,
    nextBillingDate: candidate.nextBillingDate,
    category: candidate.category,
    payment: candidate.payment,
    reminderDays: candidate.reminderDays,
    status: candidate.status,
    ownerType: candidate.ownerType,
    splitMode: candidate.splitMode,
    editPermission: candidate.editPermission,
    reminderTarget: candidate.reminderTarget,
    note: candidate.note,
    shareEmails,
    contributions: candidate.contributions || []
  };
}

function openDialog(item) {
  item = null;
  populateGroupSelect();
  elements.dialogTitle.textContent = item ? "編輯訂閱" : "新增訂閱";
  elements.deleteButton.style.visibility = item ? "visible" : "hidden";
  formFields.id.value = item?.id || "";
  formFields.name.value = item?.name || "";
  formFields.amount.value = item?.amount || "";
  formFields.cycle.value = item?.cycle || "monthly";
  formFields.nextBillingDate.value = item?.nextBillingDate || addDays(today, 30);
  formFields.category.value = item?.category || "影音娛樂";
  formFields.payment.value = item?.payment || "";
  formFields.reminderDays.value = item?.reminderDays || getCurrentUserSettings().defaultReminderDays;
  formFields.status.value = item?.status || "active";
  formFields.ownerType.value = item?.ownerType || "personal";
  formFields.group.value = item?.groupId || getFirstUserGroup()?.id || "";
  formFields.newGroupName.value = "";
  formFields.shareWith.value = item ? getShareWithEmails(item).join(", ") : "";
  formFields.splitMode.value = item?.splitMode || "equal";
  formFields.reminderTarget.value = item?.reminderTarget || "payer_only";
  formFields.note.value = item?.note || "";
  updateOwnershipControls();
  renderFriendPickerControls();
  setWizardStep(1);
  elements.dialog.showModal();
}

async function saveSubscriptionFromForm() {
  const id = formFields.id.value || createId();
  const existing = subscriptions.find((item) => item.id === id);
  const selectedGroup = resolveSelectedGroup();
  const ownerType = formFields.ownerType.value === "shared" && selectedGroup ? "shared" : "personal";
  let participants = buildParticipants(ownerType, existing);
  const contributions = buildContributions(ownerType, participants);
  const payerUserId = contributions.find((entry) => entry.amount > 0)?.userId || currentUserId;
  let payload = {
    id,
    name: formFields.name.value.trim(),
    amount: Math.round(Number(formFields.amount.value) || 0),
    currency: settings.currency,
    cycle: formFields.cycle.value,
    nextBillingDate: formFields.nextBillingDate.value,
    category: formFields.category.value,
    payment: formFields.payment.value.trim() || "未設定",
    reminderDays: Number(formFields.reminderDays.value),
    status: formFields.status.value,
    ownerType,
    ownerUserId: existing?.ownerUserId || currentUserId,
    groupId: ownerType === "shared" ? selectedGroup.id : "",
    payerUserId,
    splitMode: ownerType === "shared" ? formFields.splitMode.value : "single",
    contributions,
    participants,
    editPermission: "creator_only",
    reminderTarget: ownerType === "shared" ? formFields.reminderTarget.value : "payer_only",
    note: formFields.note.value.trim(),
    source: formFields.id.value ? "手動更新" : "手動建立"
  };
  if (hasApiSession()) {
    try {
      await saveSubscriptionViaApi(payload, Boolean(existing));
      elements.dialog.close();
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  const changedFields = existing ? getMaterialChangeLabels(existing, payload) : [];
  const affectedReapprovalUsers = changedFields.length ? getReapprovalUserIds(existing, payload) : [];
  if (affectedReapprovalUsers.length) {
    payload = applyReapprovalRequirement(payload, affectedReapprovalUsers, changedFields);
    notifySubscriptionUpdate(payload, currentUserId, affectedReapprovalUsers, changedFields);
  }

  const existingIndex = subscriptions.findIndex((item) => item.id === id);
  if (existingIndex >= 0) {
    subscriptions[existingIndex] = { ...subscriptions[existingIndex], ...payload };
    logActivity(
      "subscription_updated",
      `修改訂閱：${payload.name}`,
      affectedReapprovalUsers.length
        ? `已修改 ${changedFields.join("、")}，其他成員需要重新同意。`
        : "訂閱資訊已更新。",
      getActivityRecipientsForSubscription(payload)
    );
  } else {
    subscriptions.push(payload);
    logActivity("subscription_created", `新增訂閱：${payload.name}`, payload.ownerType === "shared" ? "已建立共享訂閱邀請。" : "已建立個人訂閱。", getActivityRecipientsForSubscription(payload));
  }

  persistSubscriptions();
  elements.dialog.close();
  render();
}

async function saveSubscriptionViaApi(payload, isExisting) {
  if (isExisting) {
    await apiWriteAndSync(`/api/subscriptions/${payload.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        name: payload.name,
        amount: payload.amount,
        cycle: payload.cycle,
        nextBillingDate: payload.nextBillingDate,
        category: payload.category,
        payment: payload.payment,
        reminderDays: payload.reminderDays,
        reminderTarget: payload.reminderTarget,
        status: payload.status,
        splitMode: payload.splitMode,
        shareEmails: payload.ownerType === "shared" ? parseShareEmails() : [],
        contributions: payload.ownerType === "shared" ? payload.contributions : []
      })
    });
    return;
  }
  await apiWriteAndSync("/api/subscriptions", {
    method: "POST",
    body: JSON.stringify({
      name: payload.name,
      amount: payload.amount,
      currency: payload.currency,
      cycle: payload.cycle,
      nextBillingDate: payload.nextBillingDate,
      category: payload.category,
      payment: payload.payment,
      reminderDays: payload.reminderDays,
      ownerType: payload.ownerType,
      splitMode: payload.splitMode,
      reminderTarget: payload.reminderTarget,
      shareEmails: payload.ownerType === "shared" ? parseShareEmails() : [],
      contributions: payload.ownerType === "shared" ? payload.contributions : []
    })
  });
}

function parseCsvImport(text) {
  importWarnings = [];
  const rows = parseCsvRows(text).filter((row) => row.some((cell) => cell.trim()));
  if (rows.length < 2) return [];

  const header = rows[0].map(normalizeHeader);
  return rows
    .slice(1)
    .map((row, index) => rowToSubscriptionCandidate(header, row, index + 2))
    .filter(Boolean);
}

function rowToSubscriptionCandidate(header, row, rowNumber = 0) {
  const get = (name) => row[header.indexOf(name)]?.trim() || "";
  const name = get("name");
  const amount = Number(get("amount").replace(/,/g, ""));
  const nextBillingDate = normalizeDate(get("nextBillingDate"));
  if (!name || !amount || !nextBillingDate) {
    importWarnings.push(`第 ${rowNumber || "?"} 列未匯入：名稱、金額或下次扣款日不完整。`);
    return null;
  }

  const requestedOwnerType = normalizeOwnerType(get("ownerType"));
  const shareEmails = parseEmailList(get("sharedWith"));
  const acceptedFriendEmails = new Set(getCurrentFriends().map((friend) => friend.email.toLowerCase()));
  const rejectedShareEmails = shareEmails.filter((email) => !acceptedFriendEmails.has(email));
  const sharedUsers = shareEmails
    .filter((email) => acceptedFriendEmails.has(email))
    .map((email) => users.find((user) => user.email.toLowerCase() === email))
    .filter(Boolean);
  const ownerType = requestedOwnerType === "shared" && sharedUsers.length ? "shared" : "personal";
  const group = ownerType === "shared" ? ensureDefaultFriendGroup() : null;
  const userSettings = getCurrentUserSettings();
  const participants = ownerType === "shared"
    ? [
        {
          userId: currentUserId,
          email: getCurrentUser().email,
          status: "accepted",
          amount: amount / (sharedUsers.length + 1)
        },
        ...sharedUsers.map((user) => ({
          userId: user.id,
          email: user.email,
          status: "pending",
          amount: amount / (sharedUsers.length + 1)
        }))
      ]
    : undefined;
  const warnings = [];
  if (requestedOwnerType === "shared" && !shareEmails.length) {
    warnings.push("共享訂閱未填共享好友 Email，已改為個人訂閱");
  }
  if (rejectedShareEmails.length) {
    warnings.push(`以下 Email 尚非已同意好友，未加入共享：${rejectedShareEmails.join("、")}`);
  }
  if (requestedOwnerType === "shared" && ownerType === "personal") {
    warnings.push("沒有可用的已同意好友，已改為個人訂閱");
  }
  warnings.forEach((warning) => importWarnings.push(`第 ${rowNumber || "?"} 列：${warning}`));

  return normalizeSubscription({
    id: createId(),
    name,
    amount,
    currency: settings.currency,
    cycle: normalizeCycle(get("cycle")),
    nextBillingDate,
    category: get("category") || inferCategory(name),
    payment: get("payment") || "未設定",
    reminderDays: Number(get("reminderDays")) || Number(userSettings.defaultReminderDays),
    status: normalizeStatus(get("status")),
    ownerType,
    ownerUserId: currentUserId,
    groupId: ownerType === "shared" ? group?.id || "" : "",
    payerUserId: currentUserId,
    participants,
    reminderTarget: ownerType === "shared" ? normalizeReminderTarget(get("reminderTarget")) : "payer_only",
    note: get("note"),
    source: "CSV 匯入",
    importWarnings: warnings
  });
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  row.push(cell);
  rows.push(row);
  return rows;
}

function parseEmailList(value) {
  return String(value || "")
    .split(/[,，;\n]/)
    .map((email) => email.trim().toLowerCase())
    .filter((email, index, list) => email && email.includes("@") && list.indexOf(email) === index);
}

function inferCategory(text) {
  if (/netflix|youtube|spotify|disney|hbo|影音|premium/i.test(text)) return "影音娛樂";
  if (/notion|adobe|github|canva|軟體|工具/i.test(text)) return "軟體工具";
  if (/配送|牛奶|鮮乳|咖啡|生活/i.test(text)) return "生活配送";
  if (/健身|健康|瑜伽/i.test(text)) return "健身健康";
  if (/會員|member/i.test(text)) return "會員服務";
  return "其他";
}

function buildCsvTemplate() {
  return [
    csvHeader().join(","),
    [
      "YouTube Premium",
      "179",
      "每月",
      "2026-07-02",
      "影音娛樂",
      "信用卡",
      "個人",
      "",
      "",
      "只提醒付款者",
      "3",
      "啟用",
      "個人方案"
    ].map(escapeCsvCell).join(","),
    [
      "家庭網路費",
      "999",
      "每月",
      "2026-07-01",
      "會員服務",
      "信用卡",
      "共享",
      "b@example.com",
      "A 使用者",
      "提醒所有成員",
      "7",
      "啟用",
      "A 與 B 共用"
    ].map(escapeCsvCell).join(",")
  ].join("\n");
}

function buildCsvExport(items) {
  return [
    csvHeader().join(","),
    ...items.map((item) => {
      const group = getGroup(item.groupId);
      const payer = getUser(item.payerUserId);
      const sharedWith = item.ownerType === "shared"
        ? getSubscriptionParticipants(item)
            .filter((participant) => participant.userId !== item.ownerUserId)
            .map((participant) => participant.email || getUser(participant.userId)?.email)
            .filter(Boolean)
            .join(";")
        : "";
      return [
        item.name,
        item.amount,
        cycleToLabel(item.cycle),
        item.nextBillingDate,
        item.category,
        item.payment,
        item.ownerType === "shared" ? "共享" : "個人",
        item.ownerType === "shared" ? sharedWith || group?.name || "" : "",
        item.ownerType === "shared" ? payer?.name || "" : "",
        item.reminderTarget === "all_members" ? "提醒所有成員" : "只提醒付款者",
        item.reminderDays,
        item.status === "paused" ? "暫停" : "啟用",
        item.note
      ].map(escapeCsvCell).join(",");
    })
  ].join("\n");
}

function csvHeader() {
  return ["名稱", "金額", "週期", "下次扣款日", "類別", "付款方式", "歸屬", "共享好友Email", "付款者", "提醒對象", "提醒天數", "狀態", "備註"];
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function normalizeHeader(value) {
  const normalized = value.trim().toLowerCase();
  const map = {
    name: "name",
    名稱: "name",
    amount: "amount",
    金額: "amount",
    cycle: "cycle",
    週期: "cycle",
    nextbillingdate: "nextBillingDate",
    next_billing_date: "nextBillingDate",
    下次扣款日: "nextBillingDate",
    category: "category",
    類別: "category",
    payment: "payment",
    付款方式: "payment",
    ownertype: "ownerType",
    owner_type: "ownerType",
    歸屬: "ownerType",
    group: "group",
    groupname: "group",
    共享群組: "group",
    共享分類: "group",
    sharedwith: "sharedWith",
    sharedwithemails: "sharedWith",
    shared_with: "sharedWith",
    共享好友email: "sharedWith",
    共享好友: "sharedWith",
    payer: "payer",
    付款者: "payer",
    remindertarget: "reminderTarget",
    reminder_target: "reminderTarget",
    提醒對象: "reminderTarget",
    reminderdays: "reminderDays",
    reminder_days: "reminderDays",
    提醒天數: "reminderDays",
    status: "status",
    狀態: "status",
    note: "note",
    備註: "note"
  };
  return map[normalized] || normalized;
}

function normalizeCycle(value) {
  if (/每年|year|yearly/i.test(value)) return "yearly";
  if (/每週|weekly|week/i.test(value)) return "weekly";
  if (/30|自訂|custom/i.test(value)) return "custom";
  return "monthly";
}

function cycleToLabel(value) {
  return {
    monthly: "每月",
    yearly: "每年",
    weekly: "每週",
    custom: "每30天"
  }[value] || "每月";
}

function normalizeOwnerType(value) {
  return /共享|shared|group/i.test(value) ? "shared" : "personal";
}

function normalizeReminderTarget(value) {
  return /所有|all/i.test(value) ? "all_members" : "payer_only";
}

function normalizeStatus(value) {
  return /暫停|paused/i.test(value) ? "paused" : "active";
}

function normalizeDate(value) {
  const match = value.match(/(20\d{2})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!match) return "";
  return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
}

function findGroupByName(name) {
  return groups.find((group) => group.name === name);
}

function findUserByName(name) {
  return users.find((user) => user.name === name || user.email === name);
}

function downloadTextFile(text, filename, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function toMonthlyAmount(item) {
  const amount = Number(item.amount);
  if (item.cycle === "yearly") return amount / 12;
  if (item.cycle === "weekly") return amount * 4.345;
  return amount;
}

function daysUntil(dateValue) {
  const date = new Date(dateValue);
  date.setHours(0, 0, 0, 0);
  return Math.ceil((date - today) / 86400000);
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return toDateInputValue(next);
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `sub_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function createUserId(email) {
  const safeEmail = email.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
  return `user-${safeEmail || Date.now()}`;
}

function formatDate(dateValue) {
  return new Intl.DateTimeFormat("zh-TW", {
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(dateValue));
}

function formatMoney(value) {
  return new Intl.NumberFormat("zh-TW", {
    style: "currency",
    currency: settings.currency,
    maximumFractionDigits: 0
  }).format(value);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function readSessionValue(key) {
  try {
    return globalThis.sessionStorage?.getItem(key) || "";
  } catch {
    return "";
  }
}

function writeSessionValue(key, value) {
  try {
    if (value) globalThis.sessionStorage?.setItem(key, value);
    else globalThis.sessionStorage?.removeItem(key);
  } catch {
    // Session storage is unavailable in the logic-only QA VM.
  }
}

function loadSubscriptions() {
  const stored = localStorage.getItem(storageKey);
  const loaded = stored ? JSON.parse(stored) : sampleSubscriptions;
  return loaded.map(normalizeSubscription);
}

function persistSubscriptions() {
  localStorage.setItem(storageKey, JSON.stringify(subscriptions));
}

function loadSettings() {
  const stored = localStorage.getItem(settingsKey);
  const defaults = {
    currency: "TWD",
    defaultReminderDays: 3,
    emailReminderEnabled: true,
    reminderEmail: "",
    users: {}
  };
  const loaded = stored ? { ...defaults, ...JSON.parse(stored) } : defaults;
  return {
    ...loaded,
    users: {
      ...users.reduce((acc, user) => {
        acc[user.id] = {
          reminderEmail: user.email,
          defaultReminderDays: loaded.defaultReminderDays,
          emailReminderEnabled: loaded.emailReminderEnabled
        };
        return acc;
      }, {}),
      ...(loaded.users || {})
    }
  };
}

function loadSentGmailLog() {
  const stored = localStorage.getItem(sentGmailKey);
  return stored ? JSON.parse(stored) : [];
}

function loadNotifications() {
  const stored = localStorage.getItem(notificationsKey);
  return stored ? JSON.parse(stored) : [];
}

function persistNotifications() {
  localStorage.setItem(notificationsKey, JSON.stringify(notifications));
}

function loadActivityLog() {
  const stored = localStorage.getItem(activityLogKey);
  return stored ? JSON.parse(stored) : [];
}

function persistActivityLog() {
  localStorage.setItem(activityLogKey, JSON.stringify(activityLog));
}

function recordGmailCompose(subscriptionId) {
  sentGmailLog = [
    ...sentGmailLog.filter((entry) => !(entry.userId === currentUserId && entry.subscriptionId === subscriptionId)),
    {
      userId: currentUserId,
      subscriptionId,
      openedAt: new Date().toISOString()
    }
  ];
  localStorage.setItem(sentGmailKey, JSON.stringify(sentGmailLog));
  renderReminderPreview();
}

function saveSettings() {
  const current = getCurrentUserSettings();
  settings = {
    ...settings,
    currency: elements.currencySelect.value,
    defaultReminderDays: Number(elements.defaultReminderDays.value),
    users: {
      ...(settings.users || {}),
      [currentUserId]: {
        ...current,
        defaultReminderDays: Number(elements.defaultReminderDays.value),
        emailReminderEnabled: elements.emailReminderToggle.checked,
        notificationEnabled: elements.notificationToggle.checked,
        reminderEmail: elements.reminderEmailInput.value.trim()
      }
    }
  };
  localStorage.setItem(settingsKey, JSON.stringify(settings));
  if (hasApiSession()) {
    void apiRequest("/api/settings", {
      method: "PATCH",
      body: JSON.stringify({
        defaultReminderDays: Number(elements.defaultReminderDays.value),
        emailReminderEnabled: elements.emailReminderToggle.checked,
        notificationEnabled: elements.notificationToggle.checked,
        reminderEmail: elements.reminderEmailInput.value.trim()
      })
    }).catch((error) => {
      apiSession.lastError = error.message;
    });
  }
  render();
}

function applySettingsToForm() {
  const userSettings = getCurrentUserSettings();
  elements.reminderEmailInput.value = userSettings.reminderEmail;
  elements.currencySelect.value = settings.currency;
  elements.defaultReminderDays.value = userSettings.defaultReminderDays;
  elements.emailReminderToggle.checked = userSettings.emailReminderEnabled;
  elements.notificationToggle.checked = userSettings.notificationEnabled;
}

function getUpcomingReminderItems() {
  const reminderDays = Number(getCurrentUserSettings().defaultReminderDays);
  return subscriptions
    .filter((item) => item.status === "active")
    .filter((item) => canUserAccessSubscription(item, currentUserId))
    .filter((item) => shouldReceiveReminder(item, currentUserId))
    .filter((item) => {
      const days = daysUntil(item.nextBillingDate);
      return days >= 0 && days <= reminderDays;
    })
    .sort((a, b) => new Date(a.nextBillingDate) - new Date(b.nextBillingDate));
}

function buildGmailComposeUrl(item, userSettings) {
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: userSettings.reminderEmail,
    su: `訂閱扣款提醒：${item.name}`,
    body: `${item.name} 將於 ${item.nextBillingDate} 扣款 ${formatMoney(item.amount)}。\n\n這封信是 SubPilot 依你的提醒設定產生。`
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

function loadUsers() {
  const stored = localStorage.getItem(usersKey);
  return stored ? JSON.parse(stored) : sampleUsers;
}

function persistUsers() {
  localStorage.setItem(usersKey, JSON.stringify(users));
}

function loadGroups() {
  const stored = localStorage.getItem(groupsKey);
  return stored ? JSON.parse(stored) : sampleGroups;
}

function persistGroups() {
  localStorage.setItem(groupsKey, JSON.stringify(groups));
}

function loadFriends() {
  const stored = localStorage.getItem(friendsKey);
  const loaded = stored ? JSON.parse(stored) : sampleFriends;
  return loaded.map(normalizeFriendRecord);
}

function persistFriends() {
  localStorage.setItem(friendsKey, JSON.stringify(friends));
}

function normalizeFriendRecord(friend) {
  return {
    ...friend,
    requestedByUserId: friend.requestedByUserId || friend.userId,
    status: friend.status || "accepted",
    respondedAt: friend.respondedAt || ""
  };
}

function loadGroupInvites() {
  const stored = localStorage.getItem(groupInvitesKey);
  return stored ? JSON.parse(stored) : sampleGroupInvites;
}

function persistGroupInvites() {
  localStorage.setItem(groupInvitesKey, JSON.stringify(groupInvites));
}

function loadCurrentUserId() {
  const stored = localStorage.getItem(currentUserKey);
  return users.some((user) => user.id === stored) ? stored : "";
}

function normalizeSubscription(item) {
  const ownerType = item.ownerType || "personal";
  const ownerUserId = item.ownerUserId || currentUserId || users[0].id;
  const groupId = ownerType === "shared" ? item.groupId || getFirstUserGroup(ownerUserId)?.id || "" : "";
  const normalized = {
    ...item,
    name: item.name || "未命名訂閱",
    amount: Number(item.amount) || 0,
    currency: item.currency || settings?.currency || "TWD",
    cycle: item.cycle || "monthly",
    nextBillingDate: item.nextBillingDate || addDays(today, 30),
    category: item.category || "未分類",
    payment: item.payment || "未設定",
    reminderDays: Number(item.reminderDays) || 3,
    status: item.status || "active",
    note: item.note || "",
    source: item.source || "後端同步",
    ownerType,
    ownerUserId,
    groupId,
    payerUserId: item.payerUserId || ownerUserId,
    splitMode: item.splitMode || (ownerType === "shared" ? "equal" : "single"),
    editPermission: item.editPermission || "creator_only",
    reminderTarget: item.reminderTarget || "payer_only"
  };
  const participants = normalizeParticipants(normalized);
  return {
    ...normalized,
    participants,
    contributions: item.contributions?.length ? item.contributions : normalizeContributions(normalized)
  };
}

function getCurrentUser() {
  return users.find((user) => user.id === currentUserId);
}

function getUser(userId) {
  return users.find((user) => user.id === userId);
}

function getGroup(groupId) {
  return groups.find((group) => group.id === groupId);
}

function getFirstUserGroup(userId = currentUserId) {
  return groups.find((group) => group.memberIds.includes(userId));
}

function getGroupOwnerId(groupId) {
  return getGroup(groupId)?.ownerUserId || currentUserId;
}

function getGroupMembers(groupId) {
  return getGroup(groupId)?.memberIds.map(getUser).filter(Boolean) || [getCurrentUser()];
}

function getCurrentFriends() {
  return friends
    .filter((friend) => friend.userId === currentUserId && friend.status === "accepted")
    .map((friend) => getUser(friend.friendUserId))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
}

async function addFriendByEmail(emailValue) {
  const email = emailValue.trim().toLowerCase();
  if (!email || !email.includes("@")) return;
  if (hasApiSession()) {
    try {
      await apiWriteAndSync("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ email })
      });
      elements.friendEmailInput.value = "";
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  const friendUser = ensureUserByEmail(email);
  if (!friendUser || friendUser.id === currentUserId) return;
  const existing = getFriendLink(currentUserId, friendUser.id);
  if (existing?.status === "accepted") return;
  if (existing?.status === "pending" && existing.requestedByUserId !== currentUserId) {
    acceptFriendRequest(friendUser.id);
    elements.friendEmailInput.value = "";
    return;
  }
  upsertFriendPair(currentUserId, friendUser.id, "pending", currentUserId);
  logActivity("friend_response", "送出好友邀請", `已邀請 ${friendUser.email} 成為好友。`, [friendUser.id]);
  elements.friendEmailInput.value = "";
  persistFriends();
  render();
}

function upsertFriendPair(userId, friendUserId, status, requestedByUserId) {
  const now = new Date().toISOString();
  [
    [userId, friendUserId],
    [friendUserId, userId]
  ].forEach(([ownerId, targetId]) => {
    const existing = friends.find((friend) => friend.userId === ownerId && friend.friendUserId === targetId);
    if (existing) {
      existing.status = status;
      existing.requestedByUserId = requestedByUserId;
      existing.respondedAt = status === "accepted" || status === "declined" ? now : "";
    } else {
      friends.push({
        id: createId(),
        userId: ownerId,
        friendUserId: targetId,
        requestedByUserId,
        status,
        createdAt: now
      });
    }
  });
}

function getFriendLink(userId, friendUserId) {
  return friends.find((friend) => friend.userId === userId && friend.friendUserId === friendUserId);
}

async function acceptFriendRequest(friendUserId) {
  if (hasApiSession()) {
    try {
      await apiWriteAndSync(`/api/friends/${friendUserId}/accept`, { method: "POST", body: JSON.stringify({}) });
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  const link = getFriendLink(currentUserId, friendUserId);
  if (!link || link.status !== "pending" || link.requestedByUserId === currentUserId) return;
  upsertFriendPair(currentUserId, friendUserId, "accepted", link.requestedByUserId);
  notifyFriendResponse(friendUserId, currentUserId, "accepted");
  logActivity("friend_response", "同意好友邀請", `${getUser(friendUserId)?.email || "對方"} 現在是你的好友。`, [friendUserId]);
  persistFriends();
  render();
}

async function declineFriendRequest(friendUserId) {
  if (hasApiSession()) {
    try {
      await apiWriteAndSync(`/api/friends/${friendUserId}/decline`, { method: "POST", body: JSON.stringify({}) });
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  const link = getFriendLink(currentUserId, friendUserId);
  if (!link || link.status !== "pending" || link.requestedByUserId === currentUserId) return;
  upsertFriendPair(currentUserId, friendUserId, "declined", link.requestedByUserId);
  notifyFriendResponse(friendUserId, currentUserId, "declined");
  logActivity("friend_response", "拒絕好友邀請", `${getUser(friendUserId)?.email || "對方"} 的好友邀請已被拒絕。`, [friendUserId]);
  persistFriends();
  render();
}

async function removeFriend(friendUserId) {
  if (hasApiSession()) {
    try {
      await apiWriteAndSync(`/api/friends/${friendUserId}`, { method: "DELETE" });
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  friends = friends.filter((friend) => !(
    (friend.userId === currentUserId && friend.friendUserId === friendUserId)
    || (friend.userId === friendUserId && friend.friendUserId === currentUserId)
  ));
  if (expandedFriendId === friendUserId) expandedFriendId = "";
  persistFriends();
  render();
}

function getSharedItemsWithFriend(friendUserId) {
  return subscriptions
    .filter((item) => item.ownerType === "shared")
    .filter((item) => getParticipantStatus(item, currentUserId) === "accepted")
    .filter((item) => getParticipantStatus(item, friendUserId) === "accepted")
    .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
}

function getFriendRecords() {
  return friends
    .filter((friend) => friend.userId === currentUserId)
    .map((friend) => ({
      link: friend,
      user: getUser(friend.friendUserId),
      sharedItems: friend.status === "accepted" ? getSharedItemsWithFriend(friend.friendUserId) : []
    }))
    .filter((record) => record.user)
    .sort((a, b) => {
      const order = { accepted: 0, pending: 1, declined: 2 };
      return (order[a.link.status] ?? 9) - (order[b.link.status] ?? 9) || a.user.name.localeCompare(b.user.name, "zh-Hant");
    });
}

function getVisibleSubscriptions() {
  return subscriptions.filter((item) => canUserAccessSubscription(item, currentUserId));
}

function getActivityRecipientsForSubscription(item) {
  if (!item) return [];
  if (item.ownerType !== "shared") return [item.ownerUserId];
  return getSubscriptionParticipants(item).map((participant) => participant.userId);
}

function canUserAccessSubscription(item, userId) {
  if (item.ownerType === "shared") {
    if (item.ownerUserId === userId) return getParticipantStatus(item, userId) !== "left";
    return getParticipantStatus(item, userId) === "accepted";
  }
  return item.ownerUserId === userId;
}

function canUserRespondToSubscriptionInvite(item, userId) {
  return item.ownerType === "shared" && getParticipantStatus(item, userId) === "pending";
}

function canUserSeeHistorySubscription(item, userId) {
  const status = getParticipantStatus(item, userId);
  if (item.ownerType !== "shared") return item.ownerUserId === userId && item.status === "paused";
  if (item.status === "paused" && (status === "accepted" || item.ownerUserId === userId)) return true;
  return status === "left" || status === "declined";
}

function shouldReceiveReminder(item, userId) {
  if (item.ownerType === "shared") {
    if (item.reminderTarget === "all_members") return canUserAccessSubscription(item, userId);
    return getParticipantStatus(item, userId) === "accepted" && normalizeContributions(item).some((entry) => entry.userId === userId && Number(entry.amount) > 0);
  }
  return item.ownerUserId === userId;
}

function canEditSubscription(item) {
  return canManageSubscription(item);
}

function canManageSubscription(item) {
  if (item.ownerType !== "shared") return item.ownerUserId === currentUserId;
  return item.ownerUserId === currentUserId;
}

function canLeaveSubscription(item) {
  return item.ownerType === "shared" && item.ownerUserId !== currentUserId && getParticipantStatus(item, currentUserId) === "accepted";
}

function normalizeContributions(item) {
  const amount = Math.round(Number(item.amount) || 0);
  if (item.ownerType !== "shared") return [{ userId: item.ownerUserId || currentUserId, amount }];
  const members = getSubscriptionParticipants(item).filter((entry) => entry.status !== "declined" && entry.status !== "left").map((entry) => getUser(entry.userId)).filter(Boolean);
  if (!members.length) return [{ userId: item.payerUserId || item.ownerUserId, amount }];
  if (item.splitMode === "custom" && item.contributions?.length) {
    return item.contributions.map((entry) => ({ ...entry, amount: Math.round(Number(entry.amount) || 0) }));
  }
  return splitIntegerAmount(amount, members.map((member) => member.id));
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

function getOwnershipLabel(item) {
  if (item.ownerType === "shared") {
    const group = getGroup(item.groupId);
    const payer = getUser(item.payerUserId);
    return `${group?.name || "共享分類"} · 付款者 ${payer?.name || "未設定"}`;
  }
  return "個人訂閱";
}

function getCurrentUserSettings() {
  return getUserSettings(currentUserId);
}

function getUserSettings(userId) {
  const user = getUser(userId);
  return {
    reminderEmail: user?.email || "",
    defaultReminderDays: settings.defaultReminderDays || 3,
    emailReminderEnabled: settings.emailReminderEnabled !== false,
    notificationEnabled: settings.notificationEnabled !== false,
    ...(settings.users?.[userId] || {})
  };
}

function normalizeParticipants(item) {
  const ownerUserId = item.ownerUserId || currentUserId || users[0].id;
  if (item.ownerType !== "shared") {
    return [{
      userId: ownerUserId,
      email: getUser(ownerUserId)?.email || "",
      status: "accepted",
      amount: Number(item.amount) || 0
    }];
  }

  const byUser = new Map();
  const addParticipant = (entry, fallbackStatus = "pending") => {
    if (!entry?.userId) return;
    const user = getUser(entry.userId);
    byUser.set(entry.userId, {
      userId: entry.userId,
      email: entry.email || user?.email || "",
      status: entry.status || (entry.userId === ownerUserId ? "accepted" : fallbackStatus),
      amount: Number(entry.amount) || Number(item.contributions?.find((contribution) => contribution.userId === entry.userId)?.amount) || 0
    });
  };

  addParticipant({ userId: ownerUserId, status: "accepted", amount: Number(item.amount) || 0 }, "accepted");
  (item.participants || []).forEach((entry) => addParticipant(entry));
  (item.contributions || [])
    .filter((entry) => entry.userId !== ownerUserId)
    .filter((entry) => !byUser.has(entry.userId))
    .forEach((entry) => addParticipant({ ...entry, status: "pending" }));
  return Array.from(byUser.values());
}

function getSubscriptionParticipants(item = {}) {
  if (!item.ownerType) return [];
  return item.participants?.length ? item.participants : normalizeParticipants(item);
}

function getParticipant(item, userId) {
  return getSubscriptionParticipants(item).find((participant) => participant.userId === userId);
}

function getParticipantStatus(item, userId) {
  if (item.ownerType !== "shared") return item.ownerUserId === userId ? "accepted" : "";
  if (item.ownerUserId === userId && !getParticipant(item, userId)) return "accepted";
  return getParticipant(item, userId)?.status || "";
}

function notifySubscriptionResponse(item, actorUserId, action) {
  if (!item || item.ownerType !== "shared") return;
  const actor = getUser(actorUserId);
  const actionText = {
    accepted: "同意加入",
    declined: "拒絕加入",
    left: "退出"
  }[action];
  if (!actionText) return;

  const recipients = new Set([item.ownerUserId]);
  getSubscriptionParticipants(item)
    .filter((participant) => participant.status === "accepted")
    .forEach((participant) => recipients.add(participant.userId));
  recipients.delete(actorUserId);

  const eventKey = `${item.id}:${actorUserId}:${action}:${Date.now()}`;
  const entries = Array.from(recipients)
    .filter((userId) => getUserSettings(userId).notificationEnabled !== false)
    .map((userId) => ({
      id: createId(),
      eventKey,
      userId,
      subscriptionId: item.id,
      actorUserId,
      type: `subscription_${action}`,
      title: `${actor?.name || actor?.email || "使用者"}${actionText} ${item.name}`,
      body: `${actor?.email || "未知使用者"} 已${actionText}團體訂閱「${item.name}」。`,
      createdAt: new Date().toISOString(),
      readAt: ""
    }));

  if (!entries.length) return;
  notifications = [...entries, ...notifications].slice(0, 100);
  persistNotifications();
}

function notifySubscriptionUpdate(item, actorUserId, affectedUserIds, changedFields) {
  if (!item || item.ownerType !== "shared" || !affectedUserIds.length) return;
  const actor = getUser(actorUserId);
  const entries = Array.from(new Set(affectedUserIds))
    .filter((userId) => userId !== actorUserId)
    .filter((userId) => getUserSettings(userId).notificationEnabled !== false)
    .map((userId) => ({
      id: createId(),
      eventKey: `${item.id}:${actorUserId}:updated:${userId}:${Date.now()}`,
      userId,
      subscriptionId: item.id,
      actorUserId,
      type: "subscription_updated",
      title: `${item.name} 需要重新同意`,
      body: `${actor?.email || "其他成員"} 修改了 ${changedFields.join("、")}，請重新確認是否加入。`,
      createdAt: new Date().toISOString(),
      readAt: ""
    }));
  if (!entries.length) return;
  notifications = [...entries, ...notifications].slice(0, 100);
  persistNotifications();
}

function notifyFriendResponse(requesterUserId, actorUserId, action) {
  if (!requesterUserId || requesterUserId === actorUserId) return;
  if (getUserSettings(requesterUserId).notificationEnabled === false) return;
  const actor = getUser(actorUserId);
  const actionText = {
    accepted: "同意好友邀請",
    declined: "拒絕好友邀請"
  }[action];
  if (!actionText) return;

  notifications = [{
    id: createId(),
    eventKey: `friend:${requesterUserId}:${actorUserId}:${action}:${Date.now()}`,
    userId: requesterUserId,
    actorUserId,
    type: `friend_${action}`,
    title: `${actor?.name || actor?.email || "使用者"}${actionText}`,
    body: `${actor?.email || "未知使用者"} 已${actionText}。`,
    createdAt: new Date().toISOString(),
    readAt: ""
  }, ...notifications].slice(0, 100);
  persistNotifications();
}

function getShareWithEmails(item) {
  if (!item || item.ownerType !== "shared") return [];
  return getSubscriptionParticipants(item)
    .filter((participant) => participant.userId !== currentUserId)
    .map((participant) => participant.email || getUser(participant.userId)?.email)
    .filter(Boolean);
}

function getDefaultShareEmailsForGroup(groupId) {
  const group = getGroup(groupId);
  if (!group) return [];
  const memberEmails = group.memberIds
    .filter((userId) => userId !== currentUserId)
    .map((userId) => getUser(userId)?.email)
    .filter(Boolean);
  const pendingEmails = groupInvites
    .filter((invite) => invite.groupId === group.id && invite.status === "pending")
    .map((invite) => invite.inviteeEmail)
    .filter(Boolean);
  return Array.from(new Set([...memberEmails, ...pendingEmails]));
}

function syncShareWithFromGroup(force) {
  if (formFields.ownerType.value !== "shared" || formFields.group.value === "__new__") return;
  if (!force && formFields.shareWith.value.trim()) return;
  formFields.shareWith.value = getDefaultShareEmailsForGroup(formFields.group.value).join(", ");
}

function parseShareEmails() {
  return formFields.shareWith.value
    .split(/[,，\n]/)
    .map((email) => email.trim().toLowerCase())
    .filter((email, index, list) => email && email.includes("@") && list.indexOf(email) === index);
}

function renderFriendPickerControls() {
  if (!formFields.friendPicker) return;
  const selectedEmails = new Set(parseShareEmails());
  const friendUsers = getCurrentFriends();
  const isShared = formFields.ownerType.value === "shared";

  if (!isShared) {
    formFields.friendPicker.innerHTML = `<div class="empty-state">個人訂閱不需要選擇好友。</div>`;
    return;
  }

  formFields.friendPicker.innerHTML = friendUsers.length
    ? friendUsers.map((friend) => `
      <label class="friend-choice">
        <input data-friend-choice="${friend.id}" type="checkbox" ${selectedEmails.has(friend.email.toLowerCase()) ? "checked" : ""} />
        <span>
          <strong>${escapeHtml(friend.name)}</strong>
          <small>${escapeHtml(friend.email)}</small>
        </span>
      </label>
    `).join("")
    : `<div class="empty-state">尚未建立好友。請先到「好友」新增好友，再回來選擇。</div>`;

  formFields.friendPicker.querySelectorAll("[data-friend-choice]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      syncShareWithFromFriendPicker();
      renderContributionControls();
    });
  });
}

function syncShareWithFromFriendPicker() {
  if (!formFields.friendPicker) return;
  const emails = Array.from(formFields.friendPicker.querySelectorAll("[data-friend-choice]:checked"))
    .map((checkbox) => getUser(checkbox.dataset.friendChoice)?.email)
    .filter(Boolean);
  formFields.shareWith.value = emails.join(", ");
}

function getShareUsersFromInput() {
  return parseShareEmails().map(ensureUserByEmail).filter(Boolean);
}

function ensureUserByEmail(email) {
  let user = users.find((item) => item.email.toLowerCase() === email);
  if (user) return user;
  user = {
    id: createUserId(email),
    name: email.split("@")[0],
    email
  };
  users.push(user);
  persistUsers();
  return user;
}

function buildParticipants(ownerType, existing) {
  const currentUser = getCurrentUser();
  if (ownerType !== "shared") {
    return [{
      userId: currentUserId,
      email: currentUser?.email || "",
      status: "accepted",
      amount: Number(formFields.amount.value) || 0
    }];
  }

  const contributionMap = new Map(readContributionInputs().map((entry) => [entry.userId, Number(entry.amount) || 0]));
  const existingMap = new Map(getSubscriptionParticipants(existing || {}).map((participant) => [participant.userId, participant]));
  const byUser = new Map();

  existingMap.forEach((participant) => {
    const user = getUser(participant.userId);
    byUser.set(participant.userId, {
      ...participant,
      email: participant.email || user?.email || "",
      amount: contributionMap.get(participant.userId) ?? participant.amount ?? 0
    });
  });

  [currentUser, ...getShareUsersFromInput()].filter(Boolean).forEach((user) => {
    const existingParticipant = existingMap.get(user.id);
    byUser.set(user.id, {
      userId: user.id,
      email: user.email,
      status: user.id === currentUserId ? "accepted" : existingParticipant?.status || "pending",
      amount: contributionMap.get(user.id) ?? existingParticipant?.amount ?? 0
    });
  });

  return Array.from(byUser.values());
}

function getMaterialChangeLabels(existing, payload) {
  if (!existing || existing.ownerType !== "shared" || payload.ownerType !== "shared") return [];
  const changes = [];
  const checks = [
    ["name", "名稱"],
    ["amount", "金額"],
    ["cycle", "週期"],
    ["nextBillingDate", "扣款日"],
    ["splitMode", "分攤方式"],
    ["editPermission", "編輯權限"],
    ["reminderTarget", "提醒對象"]
  ];
  checks.forEach(([key, label]) => {
    if (String(existing[key] ?? "") !== String(payload[key] ?? "")) changes.push(label);
  });
  if (signatureSubscriptionMembers(existing) !== signatureSubscriptionMembers(payload)) changes.push("成員");
  if (signatureContributions(existing) !== signatureContributions(payload)) changes.push("分攤金額");
  return Array.from(new Set(changes));
}

function signatureSubscriptionMembers(item) {
  return getSubscriptionParticipants(item)
    .filter((participant) => participant.status !== "left")
    .map((participant) => `${participant.userId}:${participant.status}`)
    .sort()
    .join("|");
}

function signatureContributions(item) {
  return normalizeContributions(item)
    .map((entry) => `${entry.userId}:${Number(entry.amount) || 0}`)
    .sort()
    .join("|");
}

function getReapprovalUserIds(existing, payload) {
  if (!existing || payload.ownerType !== "shared") return [];
  const payloadParticipants = new Set(getSubscriptionParticipants(payload).map((participant) => participant.userId));
  return getSubscriptionParticipants(existing)
    .filter((participant) => participant.status === "accepted")
    .filter((participant) => participant.userId !== currentUserId)
    .filter((participant) => payloadParticipants.has(participant.userId))
    .map((participant) => participant.userId);
}

function applyReapprovalRequirement(payload, userIds, changedFields) {
  const affected = new Set(userIds);
  return {
    ...payload,
    reapproval: {
      changedByUserId: currentUserId,
      changedAt: new Date().toISOString(),
      fields: changedFields
    },
    participants: getSubscriptionParticipants(payload).map((participant) => (
      affected.has(participant.userId) && participant.status === "accepted"
        ? {
            ...participant,
            status: "pending",
            reapprovalRequired: true,
            reapprovalFields: changedFields,
            reapprovalRequestedAt: new Date().toISOString()
          }
        : participant
    ))
  };
}

async function acceptSubscriptionInvite(subscriptionId) {
  if (hasApiSession()) {
    try {
      await apiWriteAndSync(`/api/subscriptions/${subscriptionId}/respond`, {
        method: "POST",
        body: JSON.stringify({ action: "accept" })
      });
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  const item = subscriptions.find((subscription) => subscription.id === subscriptionId);
  const participant = getParticipant(item, currentUserId);
  if (!item || !participant || participant.status !== "pending") return;
  item.participants = getSubscriptionParticipants(item).map((entry) => entry.userId === currentUserId ? {
    ...entry,
    status: "accepted",
    reapprovalRequired: false,
    reapprovalFields: [],
    reapprovalRequestedAt: ""
  } : entry);
  notifySubscriptionResponse(item, currentUserId, "accepted");
  logActivity("subscription_response", `同意加入：${item.name}`, "成員已同意這筆共享訂閱。", getActivityRecipientsForSubscription(item));
  persistSubscriptions();
  render();
}

async function declineSubscriptionInvite(subscriptionId) {
  if (hasApiSession()) {
    try {
      await apiWriteAndSync(`/api/subscriptions/${subscriptionId}/respond`, {
        method: "POST",
        body: JSON.stringify({ action: "decline" })
      });
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  const item = subscriptions.find((subscription) => subscription.id === subscriptionId);
  const participant = getParticipant(item, currentUserId);
  if (!item || !participant || participant.status !== "pending") return;
  item.participants = getSubscriptionParticipants(item).map((entry) => entry.userId === currentUserId ? { ...entry, status: "declined" } : entry);
  notifySubscriptionResponse(item, currentUserId, "declined");
  logActivity("subscription_response", `拒絕加入：${item.name}`, "成員已拒絕這筆共享訂閱。", getActivityRecipientsForSubscription(item));
  persistSubscriptions();
  render();
}

async function leaveSubscription(subscriptionId) {
  if (hasApiSession()) {
    try {
      await apiWriteAndSync(`/api/subscriptions/${subscriptionId}/leave`, {
        method: "POST",
        body: JSON.stringify({})
      });
      expandedSubscriptionId = "";
      return;
    } catch (error) {
      apiSession.lastError = error.message;
    }
  }
  const item = subscriptions.find((subscription) => subscription.id === subscriptionId);
  if (!item || !canLeaveSubscription(item)) return;
  item.participants = getSubscriptionParticipants(item).map((entry) => entry.userId === currentUserId ? { ...entry, status: "left" } : entry);
  notifySubscriptionResponse(item, currentUserId, "left");
  logActivity("subscription_response", `退出訂閱：${item.name}`, "成員已退出這筆共享訂閱。", getActivityRecipientsForSubscription(item));
  expandedSubscriptionId = "";
  persistSubscriptions();
  render();
}

function populateGroupSelect() {
  const userGroups = groups.filter((group) => group.memberIds.includes(currentUserId));
  formFields.group.innerHTML = [
    ...userGroups.map((group) => `<option value="${group.id}">${escapeHtml(group.name)}</option>`),
    `<option value="__new__">建立新共享分類</option>`
  ].join("");
  if (!formFields.group.value && userGroups[0]) {
    formFields.group.value = userGroups[0].id;
  }
  renderContributionControls();
}

function updateOwnershipControls() {
  const isShared = formFields.ownerType.value === "shared";
  formFields.group.disabled = !isShared;
  formFields.groupField.classList.add("is-hidden");
  formFields.splitMode.disabled = !isShared;
  formFields.reminderTarget.disabled = !isShared;
  formFields.newGroupField.classList.toggle("is-hidden", !isShared || formFields.group.value !== "__new__");
  formFields.shareWithField.classList.toggle("is-hidden", !isShared);
  renderFriendPickerControls();
  renderContributionControls();
}

function resolveSelectedGroup() {
  if (formFields.ownerType.value !== "shared") return null;
  if (formFields.group.value !== "__new__") return getGroup(formFields.group.value) || ensureDefaultFriendGroup();

  const name = formFields.newGroupName.value.trim() || "未命名共享分類";
  const existing = groups.find((group) => group.name === name && group.ownerUserId === currentUserId);
  if (existing) return existing;

  const group = {
    id: createId(),
    name,
    ownerUserId: currentUserId,
    memberIds: [currentUserId]
  };
  groups.push(group);
  persistGroups();
  populateGroupSelect();
  formFields.group.value = group.id;
  return group;
}

function ensureDefaultFriendGroup() {
  const existing = groups.find((group) => group.name === "好友共享" && group.ownerUserId === currentUserId);
  if (existing) return existing;
  const group = {
    id: createId(),
    name: "好友共享",
    ownerUserId: currentUserId,
    memberIds: [currentUserId]
  };
  groups.push(group);
  persistGroups();
  populateGroupSelect();
  formFields.group.value = group.id;
  return group;
}

function getSelectedGroupMembers() {
  if (formFields.ownerType.value !== "shared") return [getCurrentUser()];
  const editing = getEditingSubscription();
  const members = new Map();
  members.set(currentUserId, getCurrentUser());
  getSubscriptionParticipants(editing || {})
    .map((participant) => getUser(participant.userId))
    .filter(Boolean)
    .forEach((user) => members.set(user.id, user));
  getShareUsersFromInput()
    .forEach((user) => members.set(user.id, user));
  return Array.from(members.values()).filter(Boolean);
}

function getEditingSubscription() {
  return subscriptions.find((item) => item.id === formFields.id.value);
}

function renderContributionControls() {
  const members = getSelectedGroupMembers();
  const amount = Math.round(Number(formFields.amount.value) || 0);
  const isShared = formFields.ownerType.value === "shared";
  const editing = getEditingSubscription();

  if (!isShared) {
    formFields.contributionList.innerHTML = `<div class="empty-state">個人訂閱不需要設定分攤。</div>`;
    renderSplitStatus([{ userId: currentUserId, amount }], amount);
    return;
  }

  const existingMap = new Map((editing?.contributions || []).map((entry) => [entry.userId, Number(entry.amount)]));
  const participantStatus = new Map(getSubscriptionParticipants(editing || {}).map((entry) => [entry.userId, entry.status]));
  const equalMap = new Map(splitIntegerAmount(amount, members.map((member) => member.id)).map((entry) => [entry.userId, entry.amount]));
  formFields.contributionList.innerHTML = members
    .map((member) => {
      const value = formFields.splitMode.value === "equal" ? equalMap.get(member.id) || 0 : Math.round(existingMap.get(member.id) || 0);
      const statusLabel = {
        accepted: "已同意",
        pending: "待同意",
        declined: "已拒絕",
        left: "已退出"
      }[participantStatus.get(member.id)] || "待同意";
      const status = member.id === currentUserId ? "建立者/已同意" : statusLabel;
      return `
        <label class="contribution-row">
          <span>
            <strong>${escapeHtml(member.name)}</strong>
            <span>${escapeHtml(member.email)} · ${escapeHtml(status)}</span>
          </span>
          <input data-contribution-user="${member.id}" type="number" min="0" step="1" value="${value}" ${formFields.splitMode.value === "equal" ? "readonly" : ""} />
        </label>
      `;
    })
    .join("");

  formFields.contributionList.querySelectorAll("[data-contribution-user]").forEach((input) => {
    input.addEventListener("input", () => renderSplitStatus(readContributionInputs(), amount));
  });
  renderSplitStatus(readContributionInputs(), amount);
}

function readContributionInputs() {
  return Array.from(formFields.contributionList.querySelectorAll("[data-contribution-user]")).map((input) => ({
    userId: input.dataset.contributionUser,
    amount: Math.round(Number(input.value) || 0)
  }));
}

function buildContributions(ownerType, participants) {
  if (ownerType !== "shared") {
    return [{ userId: currentUserId, amount: Number(formFields.amount.value) || 0 }];
  }
  if (formFields.splitMode.value === "equal") {
    return splitIntegerAmount(formFields.amount.value, participants.map((participant) => participant.userId));
  }
  const allowedIds = new Set(participants.map((participant) => participant.userId));
  const inputMap = new Map(readContributionInputs().filter((entry) => allowedIds.has(entry.userId)).map((entry) => [entry.userId, entry]));
  return participants.map((participant) => ({
    userId: participant.userId,
    amount: Number(inputMap.get(participant.userId)?.amount ?? participant.amount ?? 0)
  }));
}

function renderSplitStatus(contributions, amount) {
  const total = contributions.reduce((sum, entry) => sum + Number(entry.amount), 0);
  const diff = Math.round((amount - total) * 100) / 100;
  formFields.splitStatus.classList.toggle("is-warning", diff !== 0);
  formFields.splitStatus.classList.toggle("is-complete", diff === 0);
  if (diff > 0) {
    formFields.splitStatus.textContent = `目前已分攤 ${formatMoney(total)}，還差 ${formatMoney(diff)}。`;
  } else if (diff < 0) {
    formFields.splitStatus.textContent = `目前已分攤 ${formatMoney(total)}，超出 ${formatMoney(Math.abs(diff))}。`;
  } else {
    formFields.splitStatus.textContent = `分攤完成，合計 ${formatMoney(total)}。`;
  }
}
