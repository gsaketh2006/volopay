# ScopeDesk — From conversation to client approval

ScopeDesk is a lightweight client proposal and project scope approval platform for freelancers, independent consultants, and small agencies.

Customers use their own external Claude session to draft structured project proposals through the **Model Context Protocol (MCP)**. ScopeDesk validates, stores, edits, publishes, and tracks client approvals directly in your **Google Sheets** spreadsheet (via Google Sheets API v4) or local `database.xlsx` workbook — with **zero internal AI models, zero LLM SDKs, zero AI API keys, and zero SQL database servers**.

---

## Product Overview

- **Target customers:** Freelancers, independent consultants, and small digital agencies.
- **Problem statement:** Freelancers lose hours turning scoping calls into clean proposals, lose track of scope revisions across email threads, and lack a clear record of what a client actually approved.
- **Solution:** Let Claude handle the thinking and writing using the customer's own Claude plan, while ScopeDesk handles persistent storage, structured editing, immutable revision publishing, private client approval links, and audit history.
- **Why Claude alone is insufficient:** A chat transcript disappears when the tab closes. Claude cannot maintain a persistent business workbook, enforce human review before publishing, lock approved revisions against silent edits, or serve an account-free public client approval link (`/p/:shareToken`) that updates a live dashboard.

## System Architecture

```
+----------------------+        HTTPS Streamable HTTP         +----------------------------------+
|   Customer's Claude  |  ------  POST/GET/DELETE /mcp  ----> |         ScopeDesk Server         |
|  (External AI Plan)  |     (Authorization: Bearer /         |  Node.js + Express + MCP SDK     |
+----------------------+      X-ScopeDesk-Token)              +----------------------------------+
                                                                 |              |              |
                                                                 v              v              v
+----------------------+        REST API (/api/*)             +------+    +----------+    +--------------+
|  Freelancer Browser  |  <---- Cookie Session Auth --------> | Zod  |    | Proposal |    |  ExcelJS +   |
|  React + Tailwind    |                                      |Schema|    | Service  |    |database.xlsx |
+----------------------+                                      +------+    +----------+    +--------------+
                                                                                ^          (Mutex + Atomic
+----------------------+        Public Link (/p/:shareToken)                    |           Temp + Backup)
|    Client Browser    |  <---- No Login Required (Immutable Snapshot) ---------+
+----------------------+
```

Both REST APIs and MCP tools share the exact same `proposalService` business logic, Zod schemas, and centralized `excelStore` module (`src/server/storage/excelStore.ts`).

## Technology Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide React
- **Backend:** Node.js, Express, Zod, Helmet, Express Rate Limit, Cookie-based HMAC sessions
- **MCP Integration:** Official `@modelcontextprotocol/sdk` (`McpServer` + `StreamableHTTPServerTransport`)
- **Storage:** Google Sheets API v4 (`GOOGLE_SHEETS_URL`, default spreadsheet `10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ`) authenticated with a Google Service Account JWT, plus automatic local `database.xlsx` (`ExcelJS`) fallback for offline development/testing.

---

## Local Installation & Startup

### Prerequisites
- Node.js 20+ (tested on Node 24)
- Writable local directory for `DATA_DIR` (defaults to `./data`)

### Installation
```bash
git clone <your-repo-url>
cd scopedesk
npm install
cp .env.example .env
```

Edit `.env` with your values (`DEMO_USER_PASSWORD`, `SESSION_SECRET`, `MCP_ACCESS_TOKEN`, and `DATA_DIR`).

Initialize `database.xlsx` and demo reviewer records (the server also performs this idempotently on startup without overwriting existing records):
```bash
npm run db:init
```

### Startup Commands
Development mode (two terminals):
```bash
npm run dev:server   # Express API + /mcp on http://localhost:3000
npm run dev:client   # Vite dev server on http://localhost:5173 (proxies /api, /mcp, /health)
```

Production single-service mode:
```bash
npm run build
SERVE_STATIC=true npm start
```

---

## Google Sheets Database Setup (`10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ`)

ScopeDesk connects directly to your Google Sheet (`https://docs.google.com/spreadsheets/d/10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ/edit?usp=sharing`) using a Google Service Account (required by Google Sheets API v4 for authenticated writes):

1. Open [Google Cloud Console](https://console.cloud.google.com/) → create or select a project → enable **Google Sheets API**.
2. Go to **IAM & Admin → Service Accounts → Create Service Account** → create a JSON key and download it.
3. Open your Google Sheet → click **Share** → add the service account's `client_email` as **Editor**.
4. Set `GOOGLE_SHEETS_URL` (already defaulted to your spreadsheet) and `GOOGLE_SERVICE_ACCOUNT_JSON` (paste the single-line JSON key) in `.env` or Render environment variables.
5. On startup, ScopeDesk automatically creates any missing tabs (`Users`, `Proposals`, `Proposal_Versions`, `Client_Responses`, `Activity_Logs`) and header rows without overwriting existing data.

*(When `GOOGLE_SERVICE_ACCOUNT_JSON` is not set locally, ScopeDesk automatically falls back to `${DATA_DIR}/database.xlsx` using ExcelJS so local offline development works immediately.)*

## Spreadsheet Schema (`Users`, `Proposals`, `Proposal_Versions`, `Client_Responses`, `Activity_Logs`)

1. **`Users`**
   `user_id`, `name`, `email`, `password_hash`, `created_at`
2. **`Proposals`**
   `proposal_id`, `title`, `client_name`, `client_email`, `overview`, `objectives` (JSON), `scope_of_work` (JSON), `deliverables` (JSON), `exclusions` (JSON), `duration`, `budget`, `currency`, `payment_terms`, `additional_terms`, `status`, `created_by`, `share_token`, `created_at`, `updated_at`
3. **`Proposal_Versions`**
   `version_id`, `proposal_id`, `version_number`, `proposal_data` (JSON snapshot + `share_token` + version status), `published_at`
4. **`Client_Responses`**
   `response_id`, `proposal_id`, `version_id`, `response`, `feedback`, `responded_at`
5. **`Activity_Logs`**
   `activity_id`, `proposal_id`, `action`, `description`, `timestamp`

### Write Safety & Security
- **Concurrency:** All workbook reads and writes run through a FIFO async mutex (`withLock`) in `src/server/storage/excelStore.ts`.
- **Atomic writes & backup:** Updates are written to a temporary `.xlsx` file, the previous valid workbook is copied atomically to `database.backup.xlsx`, and the temp file replaces `database.xlsx`.
- **Formula injection protection:** User-provided strings starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are escaped with a leading literal quote inside Excel cells (`numFmt = '@'`), then unescaped cleanly on read.
- **No silent resets:** Startup creates missing files/worksheets only and never overwrites existing proposals.

---

## Environment Variables

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `3000` | HTTP server port |
| `NODE_ENV` | Recommended | `development` | `production` enables strict secret checks & secure cookies |
| `APP_BASE_URL` | Production | `http://localhost:3000` | Public HTTPS URL returned in MCP `direct_link` responses |
| `GOOGLE_SHEETS_URL` | Yes (for Google Sheets) | Default sheet URL | Target Google Sheet URL or spreadsheet ID (`10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ`) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Yes (for Google Sheets) | — | Service account JSON key (`client_email` + `private_key`) with Editor access to the sheet |
| `STORAGE_DRIVER` | No | Auto | `google_sheets` or `excel` (auto-selects `google_sheets` when credentials are present) |
| `DATA_DIR` | Offline fallback | `./data` | Local directory for `database.xlsx` when running without Google credentials |
| `SESSION_SECRET` | Production | dev fallback | HMAC secret signing reviewer session cookies |
| `MCP_ACCESS_TOKEN` | Production | dev fallback | Workspace token authenticating `/mcp` requests |
| `DEMO_USER_EMAIL` | No | `reviewer@scopedesk.demo` | Reviewer login email |
| `DEMO_USER_PASSWORD` | Recommended | `ScopeDesk-Reviewer-2026!` | Reviewer login password (hashed with `scrypt`) |
| `DEMO_USER_NAME` | No | `Demo Reviewer` | Display name for reviewer |
| `DEMO_WORKSPACE_NAME` | No | `Northstar Consulting Studio` | Workspace header label |

---

## Reviewer Login Credentials Setup

The single-workspace reviewer account is initialized in the `Users` worksheet from `DEMO_USER_EMAIL` and `DEMO_USER_PASSWORD` (stored as a salted `scrypt` hash, never plaintext). Set `DEMO_USER_PASSWORD` in `.env` locally or in your hosting environment variables before starting the server, then sign in at `/login`.

---

## MCP Connection Instructions

Endpoint: `POST /mcp`, `GET /mcp`, `DELETE /mcp` (Streamable HTTP transport via `@modelcontextprotocol/sdk`)

Authentication headers (accepted by Claude custom connectors and `mcp-remote`):
- `Authorization: Bearer <MCP_ACCESS_TOKEN>`
- `X-ScopeDesk-Token: <MCP_ACCESS_TOKEN>`

### Tools
1. **`create_proposal`**: Validates structured fields and writes a new `Draft` row (`created_by = Claude`) to `Proposals`, returning `proposal_id`, `status`, and `direct_link`.
2. **`list_proposals`**: Lists workspace proposals with optional `status` filter.
3. **`get_proposal`**: Retrieves full structured details, revision history, and client responses for a proposal ID.
4. **`update_proposal`**: Updates `draft` or `changes_requested` proposals only; blocked on `awaiting_approval` and `approved` proposals. Never publishes or approves.

### Connecting Claude
1. Deploy ScopeDesk over public HTTPS (e.g., `https://your-app.onrender.com`).
2. In Claude → **Settings → Connectors → Add Custom Connector**, set URL to `https://your-app.onrender.com/mcp` and header `Authorization: Bearer <MCP_ACCESS_TOKEN>` (or `X-ScopeDesk-Token`).
3. Alternatively for local Claude Desktop via `mcp-remote`:
   ```json
   {
     "mcpServers": {
       "scopedesk": {
         "command": "npx",
         "args": [
           "-y",
           "mcp-remote",
           "https://your-app.onrender.com/mcp",
           "--header",
           "Authorization: Bearer <MCP_ACCESS_TOKEN>"
         ]
       }
     }
   }
   ```

### Real-Claude Verification Checklist
1. Add the HTTPS `/mcp` connector and `MCP_ACCESS_TOKEN` header in Claude.
2. Confirm Claude discovers `create_proposal`, `list_proposals`, `get_proposal`, and `update_proposal`.
3. Send the Sunrise Dental Clinic prompt:
   > "Create a project proposal for Sunrise Dental Clinic to build an appointment booking application. The budget is INR 45000, duration is 30 days, and deliverables include patient appointment booking, an admin dashboard, and patient notifications. Include reasonable objectives and project exclusions. Save the proposal to ScopeDesk as a draft."
4. Verify Claude invokes `create_proposal` and returns the ScopeDesk `proposal_id`.
5. Refresh ScopeDesk and confirm the draft appears with `Source: Claude`.
6. Close Claude completely and verify the proposal can still be edited, published, and approved via `/p/:shareToken`.

---

## Deployment (Vercel or Render + Google Sheets)

Because your live data lives in Google Sheets (`10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ`), the backend stays stateless and works cleanly on **Vercel** or **Render**.

### Option 1: Vercel (`vercel.json` + `api/index.ts`)
[vercel.json](file:///d:/Volopay/vercel.json) builds the React frontend (`dist/client/`) and routes `/api/*`, `/mcp`, and `/health` to the serverless Express handler in [api/index.ts](file:///d:/Volopay/api/index.ts) (with stateless Streamable HTTP MCP enabled automatically when `VERCEL=1`):

1. Share your Google Sheet as **Editor** with your Google Service Account `client_email`.
2. Push this repository to GitHub (without `.env`, keeping `package-lock.json`).
3. Import the repo in Vercel and configure these **Environment Variables**:
   - `STORAGE_DRIVER=google_sheets`
   - `GOOGLE_SHEETS_URL=https://docs.google.com/spreadsheets/d/10RoDA9no3hj2Naf0WajN7yIvbl1DoD8Beg3XiZewrNQ/edit?usp=sharing`
   - `GOOGLE_SERVICE_ACCOUNT_JSON=<contents of your service-account.json>`
   - `SESSION_SECRET=<64-char random hex>`
   - `MCP_ACCESS_TOKEN=<strong random MCP token>`
   - `DEMO_USER_EMAIL=reviewer@scopedesk.demo`
   - `DEMO_USER_PASSWORD=<your reviewer password>`
   - `APP_BASE_URL=https://<your-project>.vercel.app` (optional; defaults to Vercel's production URL)
4. Deploy and verify `GET https://<your-project>.vercel.app/health` returns `200 OK` with `"storage": "google_sheets"`.

### Option 2: Render (`render.yaml`)
[render.yaml](file:///d:/Volopay/render.yaml) configures a single web service (`numInstances: 1`) connected to Google Sheets:

1. Share your Google Sheet as **Editor** with your Google Service Account `client_email`.
2. Push this repository to GitHub (without `.env`, keeping `package-lock.json`).
3. Create a Blueprint / Web Service on Render from [render.yaml](file:///d:/Volopay/render.yaml).
4. Set `GOOGLE_SERVICE_ACCOUNT_JSON`, `APP_BASE_URL=https://<your-service>.onrender.com`, and `DEMO_USER_PASSWORD`.
5. Verify `GET https://<your-service>.onrender.com/health` returns `200 OK` with `"storage": "google_sheets"`.

---

## Excel Storage Limitations (MVP)

- **Single-instance locking:** Designed for a single Node.js backend process (`numInstances: 1`); horizontal multi-container scaling would introduce cross-host file lock races.
- **Scale ceiling:** Ideal for hundreds to low-thousands of proposals in an early-stage MVP; high-concurrency multi-tenant scale should migrate `excelStore.ts` to a transactional server database.
- **Single-workspace demo:** Uses environment-configured demo reviewer credentials and a shared workspace `MCP_ACCESS_TOKEN`.

---

## Testing & Verification Results

Run automated checks locally:
```bash
npm run typecheck
npm test
npm run build
```

Verified locally:
- `npm run typecheck`: TypeScript checks pass for both client and server.
- `npm test`:
  - `tests/api.test.ts`: Auth protection, login, manual creation, Zod validation, draft deletion, publishing, immutable published snapshots, account-free client approval & change requests, duplicate submission prevention, revision workflow, dashboard calculations, and verifying `/database.xlsx` is not publicly served.
  - `tests/mcp.test.ts`: Official MCP SDK `Client` + `StreamableHTTPClientTransport` handshake, tool discovery, Sunrise Dental Clinic creation verified directly inside `database.xlsx`, `list_proposals`, `get_proposal`, `update_proposal`, and published-proposal write locks.
  - `tests/excel-persistence.test.ts`: Exact worksheet/column schema verification, formula-injection neutralization inside `database.xlsx`, backup creation, full server restart persistence, and 12 simultaneous concurrent writes without workbook corruption.
- End-to-end browser verification on the built production bundle (`npm start` with `SERVE_STATIC=true`).
