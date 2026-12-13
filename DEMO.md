# ScopeDesk — Assignment Demonstration & Founder Pitch Guide

## Part 1: Two-Minute Live Demonstration Script (Target: ~110 seconds)

### Prerequisites Before Recording
- ScopeDesk deployed over public HTTPS (e.g. `https://<your-app>.onrender.com`).
- Logged into ScopeDesk in your main browser window.
- ScopeDesk MCP connector already added in Claude using `https://<your-app>.onrender.com/mcp` and your `MCP_ACCESS_TOKEN`.
- An incognito browser window ready on the side.

### Step-by-Step Flow (10 Steps)
1. **Open Claude (0:00 – 0:10):** Show Claude with the ScopeDesk MCP connector enabled in the tools/connectors menu.
2. **Connect / Verify MCP Server (0:10 – 0:15):** Briefly note the connected `/mcp` endpoint (or show the Connect Claude page in ScopeDesk).
3. **Enter the Proposal Request in Claude (0:15 – 0:30):** Paste and send:
   > "Create a project proposal for Sunrise Dental Clinic to build an appointment booking application. The budget is INR 45000, duration is 30 days, and deliverables include patient appointment booking, an admin dashboard, and patient notifications. Include reasonable objectives and project exclusions. Save the proposal to ScopeDesk as a draft."
4. **Show Claude Invoking `create_proposal` (0:30 – 0:45):** Show Claude structuring the fields and calling ScopeDesk's `create_proposal` MCP tool, returning the `proposal_id` and draft status.
5. **Open ScopeDesk & Show New Draft (0:45 – 1:00):** Switch to ScopeDesk → refresh Overview / Proposals → point out **Sunrise Dental Clinic** showing `Source: Claude` and `Status: Draft`. Click to open it.
6. **Edit Budget or Deliverables (1:00 – 1:15):** In the structured Proposal Editor, update the budget (e.g., `45000` → `48000`) or add a deliverable/exclusion, showing the Live Preview updating in real time.
7. **Save and Publish Proposal (1:15 – 1:25):** Click **Save Draft**, then click **Publish Proposal**, and click **Copy Link** on the generated `/p/:shareToken` URL.
8. **Open Client Link in Incognito (1:25 – 1:35):** Paste the `/p/:shareToken` link into an incognito window (no login) and show the clean client-facing proposal view.
9. **Approve the Proposal (1:35 – 1:45):** Enter client name/comment (optional) and click **Approve Proposal**. Show the locked confirmation state.
10. **Show Updated Dashboard Status (1:45 – 2:00):** Switch back to the freelancer's ScopeDesk Overview dashboard, refresh, and show the status updated to **Approved**, updated **Approved project value**, and the **Client approved proposal** entry in Recent Activity.

---

## Part 2: Five-Minute Founder Pitch Outline (Strict 5:00 Maximum)

Use this timing breakdown to stay comfortably under the 5-minute limit:

### 1. Founder Introduction (0:00 – 0:45 | 45 seconds)
- State your name, current role, and relevant engineering/product background.
- *(Fill in your factual background only — e.g., `[Your Name], [Years/Role] building [Real Systems You Worked On]`.)*

### 2. Previous Best Work (0:45 – 1:15 | 30 seconds)
- Highlight one concrete past project you built or shipped, with real verifiable numbers or outcomes from your actual experience.
- *(Fill in your real project — e.g., `[Project Name]`, what problem it solved, and `[Real Verified Metric/Outcome]`.)*

### 3. Business Problem & Solution (1:15 – 2:15 | 60 seconds)
- **Who it's for:** Freelancers, independent consultants, and small agencies.
- **The problem:** Scoping takes too long, proposals live in scattered docs/chats, and clients approve ambiguously over email or WhatsApp — causing scope creep.
- **Why ScopeDesk, not just Claude:** Claude can write text, but once the chat closes it cannot host persistent records, separate human review from client-facing terms, lock approved scope revisions, or provide a no-login approval link that updates a live business dashboard.
- **The architecture:** Customers pay for their own Claude subscription. ScopeDesk has **zero AI inside it** — it runs the durable business workflow via MCP, PostgreSQL, and client approval links.

### 4. Live Demonstration (2:15 – 4:15 | 120 seconds)
- Execute the 2-minute live walkthrough from Part 1:
  - Prompt Claude → Claude calls `create_proposal` via `/mcp` → Draft appears in ScopeDesk → Edit & Publish → Incognito client approves `/p/:shareToken` → Dashboard & activity log update live.

### 5. Business Model & Growth Strategy (4:15 – 5:00 | 45 seconds)
- **Cost:** ₹0 AI inference cost to ScopeDesk; only standard hosting and PostgreSQL costs.
- **Pricing:** Free (3 proposals/month), Professional at ₹499/month, Agency at ₹1,499/month.
- **First 100 customers:** Freelancer communities, LinkedIn demo posts, boutique agency outreach, and organic exposure on every shared client approval link.
- **1-year & 3-year vision:** Year 1 — reliable scope approval tool for independent professionals; Year 3 — expand into agency change requests, team workflows, and client onboarding.
