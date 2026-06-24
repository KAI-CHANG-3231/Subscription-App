# SubPilot 訂閱管理 Prototype

SubPilot 是一個用來管理個人訂閱與團體訂閱的原型專案。它的目標是讓使用者知道自己有哪些訂閱、何時扣款、誰一起分攤，以及團體訂閱是否已被對方同意。

目前專案是前端單頁應用搭配 Node.js 內建 HTTP server，適合用來展示流程、驗證產品邏輯與進行後續開發。

## 主要功能

- 使用 Email 登入，並以後端 session token 區分使用者資料。
- 個人訂閱與團體訂閱分開管理。
- 好友系統：新增好友、接受/拒絕好友邀請、刪除好友。
- 團體訂閱邀請：受邀者必須主動同意後才會看到訂閱。
- 獨立「邀請」頁：集中處理團體訂閱待回覆邀請。
- 通知中心：同意、拒絕、退出等共享狀態會通知建立者與已加入成員。
- 通知開關：關閉後不再產生新的共享狀態通知。
- 整數分攤：平分金額不產生小數，餘數優先分配給建立者。
- 訂閱狀態管理：暫停、恢復、退出團體訂閱、建立者刪除訂閱。
- CSV 匯入與匯出，方便備份或批次建立訂閱資料。
- Email 提醒 outbox，可使用 mock 模式或 Gmail API 模式測試寄送流程。
- Google OAuth / Gmail 設定狀態檢查。

## 專案結構

```text
Subscription APP/
├─ index.html              # 前端頁面
├─ styles.css              # 前端樣式
├─ app.js                  # 前端互動、狀態管理與 API 呼叫
├─ server.mjs              # Node.js 後端、API、session、提醒與 Gmail/OAuth 流程
├─ package.json            # npm scripts
├─ README.md               # 專案說明
├─ .gitignore              # 忽略 log、node_modules、本機資料
├─ qa/
│  ├─ qa-api-flow.mjs      # 後端 API 行為測試
│  ├─ qa-user-flow.mjs     # 本機前端使用者流程測試
│  └─ qa-server-ui.mjs     # 後端同步模式 UI 測試
└─ demo-screenshots/       # 展示截圖
```

## 執行需求

- Node.js 18 以上。
- 若要跑 UI QA，需要本機有 Microsoft Edge 或 Google Chrome。

此專案目前沒有外部 npm dependencies。

## 快速開始

```powershell
npm start
```

預設會啟動在：

```text
http://127.0.0.1:4173
```

如果 4173 被占用，可以指定其他 port：

```powershell
$env:PORT="5173"
npm start
```

開啟瀏覽器後，可以使用任意 Email 登入。開發模式預設也會顯示 A / B 測試帳號快捷登入。

常用測試帳號：

```text
a@example.com
b@example.com
```

## 登入模式

### 基本 Email 登入

預設模式只需要輸入 Email。這適合本機開發與產品流程展示，但不是正式身份驗證。

### 共用登入碼

可以要求所有使用者輸入同一組登入碼：

```powershell
$env:SUBPILOT_LOGIN_CODE="246810"
npm start
```

### Email 一次性登入碼

可以啟用每個 Email 專屬的一次性登入碼：

```powershell
$env:SUBPILOT_EMAIL_LOGIN_CODES="true"
$env:SUBPILOT_EMAIL_MODE="mock"
npm start
```

開發 QA 若需要直接從 API 回傳登入碼，可加上：

```powershell
$env:SUBPILOT_DEV_LOGIN_CODE_RESPONSE="true"
```

### 隱藏開發帳號快捷登入

```powershell
$env:SUBPILOT_SHOW_DEV_ACCOUNTS="false"
npm start
```

## Email 提醒與 Gmail

提醒流程會先把信件放進後端 outbox。是否真的送出取決於 Email 模式。

### 預設模式

不會真的寄信。API 會回報尚未設定寄信服務。

### Mock 模式

適合測試寄送流程，會把 outbox 信件標記為 sent，但不真的寄出。

```powershell
$env:SUBPILOT_EMAIL_MODE="mock"
npm start
```

### Gmail API 模式

需要提供 Gmail access token：

```powershell
$env:SUBPILOT_EMAIL_MODE="gmail"
$env:GMAIL_ACCESS_TOKEN="your-gmail-access-token"
npm start
```

## Google OAuth 設定

若要測試 Google OAuth / Gmail 授權流程：

```powershell
$env:GOOGLE_CLIENT_ID="your-google-client-id"
$env:GOOGLE_CLIENT_SECRET="your-google-client-secret"
$env:GOOGLE_REDIRECT_URI="http://127.0.0.1:4173/api/google/oauth/callback"
npm start
```

可選 scope：

```powershell
$env:GOOGLE_OAUTH_SCOPES="openid email profile https://www.googleapis.com/auth/gmail.send"
```

如果沒有設定 Google OAuth，系統會明確顯示尚未設定，不會假裝已連線。

## 提醒排程

使用者可以在設定頁設定提醒 Email 與提前天數，系統會將即將到期的訂閱放入 Email outbox。

若要讓外部排程器觸發所有使用者的提醒掃描：

```powershell
$env:SUBPILOT_ADMIN_TOKEN="local-admin-token"
$env:SUBPILOT_EMAIL_MODE="mock"
npm start
```

呼叫 API：

```powershell
Invoke-RestMethod -Method Post `
  -Uri "http://127.0.0.1:4173/api/admin/reminders/run" `
  -Headers @{ "x-subpilot-admin-token" = "local-admin-token" } `
  -Body '{"today":"2026-06-22"}' `
  -ContentType "application/json"
```

若要啟用 server 內建的簡易開發排程：

```powershell
$env:SUBPILOT_REMINDER_SCHEDULER="true"
$env:SUBPILOT_REMINDER_INTERVAL_MS="86400000"
npm start
```

## CSV 匯入 / 匯出

匯入頁提供 CSV 範本與匯出功能。建議使用匯出的格式再修改資料。

欄位概念：

- 名稱
- 金額
- 週期
- 下次扣款日
- 類別
- 付款方式
- 歸屬：個人或團體
- 共享好友 Email
- 提醒對象
- 提醒提前天數
- 狀態
- 備註

團體訂閱的共享對象必須是已同意好友。多個 Email 可用分號分隔。

## API 重點

常用 API：

- `POST /api/login`：登入並取得 session token。
- `GET /api/state`：取得目前使用者可見資料。
- `POST /api/subscriptions`：新增訂閱。
- `PATCH /api/subscriptions/:id`：只允許切換 `status`，不允許修改名稱、金額、日期、成員或分攤。
- `DELETE /api/subscriptions/:id`：建立者可刪除訂閱。
- `POST /api/subscriptions/:id/respond`：受邀者同意或拒絕團體訂閱。
- `POST /api/subscriptions/:id/leave`：團體成員退出訂閱。
- `POST /api/reminders/run`：替目前使用者產生提醒 outbox。
- `GET /api/email/status`：查看寄信模式。
- `POST /api/email/outbox/:id/send`：送出單一 outbox 信件。
- `POST /api/admin/reminders/run`：掃描所有使用者提醒，需要 `SUBPILOT_ADMIN_TOKEN`。

## QA 與驗證

語法檢查：

```powershell
npm run check
```

後端 API 測試：

```powershell
npm run qa:api
```

本機前端流程測試：

```powershell
npm run qa:ui
```

後端同步 UI 測試：

```powershell
npm run qa:server-ui
```

完整建議順序：

```powershell
npm run check
npm run qa:api
npm run qa:ui
npm run qa:server-ui
```

## 重要產品規則

- A 使用者的個人訂閱不會出現在 B 使用者資料中。
- 團體訂閱建立後，受邀者預設為待回覆，不會自動同意或拒絕。
- 只有受邀者真的按下同意或拒絕後，系統才會通知建立者與已加入成員。
- 好友頁只管理好友，不顯示訂閱項目名稱。
- 訂閱建立後不提供一般編輯功能；只保留明確操作：暫停、恢復、退出、刪除。
- 團體訂閱平分金額一律為整數。例：101 元兩人分攤時，建立者 51 元，另一人 50 元。

## 目前限制

- 這仍是 prototype，不是正式 production 系統。
- 預設資料存放在記憶體或本機開發資料中，不適合多人長期正式使用。
- 預設 Email 登入不是正式身份驗證；正式版本應串接 Google OAuth 或其他身份提供者。
- Gmail API 模式需要有效 token 與 Google Cloud 設定。
- 沒有資料庫 migration、部署腳本或 production build pipeline。

## 開發備註

- 前端目前是單頁原生 HTML/CSS/JS。
- 後端使用 Node.js 內建 HTTP server，沒有 Express。
- 測試檔集中在 `qa/`。
- log、`node_modules/` 與本機資料已由 `.gitignore` 忽略。
