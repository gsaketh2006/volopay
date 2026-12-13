# ScopeDesk — Business Plan & Unit Economics

## 1. Target Customers
ScopeDesk is built for:
- **Independent freelancers** (software developers, UI/UX designers, marketers, consultants) who scope 2–10 client projects per month.
- **Boutique digital agencies & studios** (2–15 people) that want standardized scope documents, clear exclusions, and auditable client approvals without heavy enterprise CRM overhead.

## 2. Value Proposition
Freelancers already pay for Claude or ChatGPT to help draft proposals, yet still spend hours formatting documents, chasing email sign-offs, and dealing with scope disputes.

ScopeDesk turns an informal Claude conversation into a structured, persistent business record with a private client approval link — keeping human judgment in control of pricing and publishing.

## 3. Proposed Pricing Tiers (Assumptions)
| Plan | Monthly Price | Target Segment | Included Limits |
| :--- | :--- | :--- | :--- |
| **Free** | ₹0 / month | Occasional freelancers testing the workflow | Up to 3 published proposals / month |
| **Professional** | ₹499 / month | Active solo freelancers & consultants | Unlimited proposals, revision history, custom workspace branding |
| **Agency** | ₹1,499 / month | Small studios & multi-person teams | Multiple team seats, shared templates, workspace audit exports |

## 4. Revenue Model
- Monthly recurring SaaS subscriptions billed in INR (with international card/USD support planned post-MVP).
- Land-and-expand motion: freelancers start on the Free tier (3 proposals/month), upgrade to Professional (₹499/mo) once ScopeDesk becomes part of their weekly client workflow, and move to Agency (₹1,499/mo) when adding collaborators.

## 5. Cost Structure (Transparent Estimates)
- **AI Inference Cost to ScopeDesk: ₹0**
  - Customers connect their own Claude accounts via MCP. ScopeDesk performs zero LLM calls and carries zero per-token AI variable cost.
- **Estimated Infrastructure & Operating Costs (Assumptions — not measured production billing):**
  - **Web Hosting with Persistent Disk (Render Starter + 1 GB Disk / VPS):** ~₹600–₹1,200/month ($7–$15/mo) for the initial Excel-backed single-instance MVP.
  - **Backups, Domain, SSL & Security Maintenance:** ~₹400–₹800/month amortized.
  - **Estimated Gross Margin Behavior:** Because AI inference cost is ₹0, incremental marginal cost per paying Professional user (₹499/mo) is minimal — enabling strong SaaS gross margins as customer volume grows and justifies migrating storage from Excel to a multi-tenant relational database.

## 6. Go-to-Market: First 100 Customers (Target Strategy)
1. **Freelancer & Indie Maker Communities:** Share live workflows showing how to connect Claude to ScopeDesk in under 2 minutes across Indian & global developer/design communities.
2. **LinkedIn Outreach & Short Product Demos:** Publish 60-second side-by-side screen recordings ("Prompt in Claude → Editable ScopeDesk Draft → Client Approval Link").
3. **Boutique Agency Partnerships:** Direct outreach to 5–15 person web/product agencies struggling with scope creep and informal WhatsApp/email approvals.
4. **Product-Led Referrals:** Every client approval page (`/p/:shareToken`) carries subtle ScopeDesk attribution ("Client Scope Review · ScopeDesk"), exposing agency clients and peer contractors to the product organically.

## 7. Roadmap & Vision (Targets)
- **1-Year Vision:** Become a reliable, lightweight proposal and scope-approval workspace for independent professionals, targeting sustainable recurring usage through frictionless Claude/MCP capture and clean client sign-off links.
- **3-Year Vision:** Expand beyond initial scope sign-off into full agency delivery workflows — structured change-request approvals, multi-seat team collaboration, client onboarding checklists, and milestone handoff tracking.

*Note: All pricing, infrastructure cost estimates, and customer milestones above represent planning assumptions and targets rather than historical or measured financial results.*
