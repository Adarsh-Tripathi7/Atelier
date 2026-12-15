# RFQ System for Interior Companies — Project Specification & Agent Context

> **Source:** `RFQ System for Interior Companies-selection.pdf`  
> **Flow Title:** *RFQ software flow, from team onboarding to price history*  
> **Baseline:** Scope of work (version 1.0, 30 November 2026), with onboarding, project creation, and three BOQ routes added.  
> **Goal:** Build a web application implementing this end-to-end RFQ workflow up to vendor selection and price history.

---

## 1. Scope & Boundaries

### In Scope
- Team onboarding (users & roles)
- Project creation & project workspace (BOQ, RFQs, quotes, vendor selection)
- Three BOQ intake routes (copy-paste package, Excel template upload, AI-assisted file upload)
- Automated BOQ row validation (`quantity`, `unit`, `package`) with error reporting & re-upload loop
- Automated package creation from the BOQ `package` column
- RFQ creation with selected packages, vendors, due date, and unique RFQ code
- Multi-channel vendor quote intake (Portal, Email, WhatsApp) with revisions allowed until due date
- Automated quote matching by RFQ code with full version history preserved
- Automated quote comparison (rates, totals, best quote highlighted)
- Vendor selection (award per package or split per line item)
- Automated item-wise price history surfaced when creating/pricing new packages

### Explicitly Out of Scope
- **PO software:** Purchase Order generation and downstream procurement/accounting happen in a separate external system (`Outside this scope`).

---

## 2. Roles & Swimlanes

| Swimlane / Actor | Responsibilities |
|---|---|
| **Admin** | Onboard team members (users & roles); create projects; choose BOQ intake route |
| **BOQ input** | Submit line items via Copy-paste package, Excel BOQ upload, or AI upload |
| **Design and techno-commercial team** | Handle BOQ validation errors (`error report, fix and re-upload`) and oversee package readiness |
| **Purchase team** | Create RFQs, review quote comparisons, and select winning vendors (per package or per line) |
| **Vendors** | Receive RFQs and submit/revise quotes via Portal, Email, or WhatsApp until the due date |
| **Price history (System)** | Store item-wise rates from saved quotes and display them for new packages |

---

## 3. End-to-End Workflow & Ownership

Legend:
- **[People]** — User / manual action in the UI or external channel
- **[Software]** — Automated system behavior
- **[Decision]** — Branching logic
- **[Out of Scope]** — External system boundary

### Phase 1: Setup (`Admin`)
1. **Onboard team members** `[People]`
   - Add users and assign roles.
2. **Create project** `[People]`
   - Project acts as the top-level container holding **BOQ, RFQs, quotes, and vendor selection**.
3. **BOQ route?** `[Decision]`
   - Choose one of three intake paths below.

### Phase 2: BOQ Intake (`BOQ input`)
1. **Route A — Copy-paste a package** `[People]` *(Fast-track)*
   - Paste line items directly and ask vendors for quotes.
   - **Bypasses** `Validate rows` and `Create packages`, going straight to **Create RFQ**.
2. **Route B — Upload Excel BOQ** `[People]` *(Structured)*
   - Upload an Excel template under the project.
   - Proceeds to **Validate rows**.
3. **Route C — Create BOQ with AI upload** `[Software]` *(AI-assisted)*
   - AI reads an uploaded file and drafts BOQ lines.
   - Proceeds to **Validate rows**.

### Phase 3: Validation & Packaging (`Design and techno-commercial team`)
*(Applies to Excel BOQ upload and AI upload routes)*
1. **Validate rows** `[Software]`
   - Checks required fields: **quantity**, **unit**, and **package**.
2. **Errors?** `[Decision]`
   - **Yes:** Generate an **error report** (`error report, fix and re-upload`), looping back to **Upload Excel BOQ**.
   - **No:** Proceed to package generation.
3. **Create packages** `[Software]`
   - Groups validated BOQ rows into packages using the **package** column.
   - Proceeds to **Create RFQ**.

### Phase 4: RFQ Issuance & Quote Collection (`Purchase team` ↔ `Vendors`)
1. **Create RFQ** `[People]` (`Purchase team`)
   - Choose **packages**, select **vendors**, set **due date**, and generate a **unique RFQ code**.
2. **Vendor responds** `[People]` (`Vendors`)
   - Vendors respond via **Portal, email, or WhatsApp**.
   - Vendors **can revise their quote until the due date**.
3. **Save quote** `[Software]` (`Vendors` lane)
   - Quotes are **matched by RFQ code**.
   - **Versions are kept** (every revision is stored without overwriting prior submissions).
   - Feeds **Compare quotes** and **Price history**.

### Phase 5: Comparison, Selection & Handoff (`Purchase team`)
1. **Compare quotes** `[Software]`
   - Displays **rates** and **totals** across vendors and marks the **best quote**.
2. **Select vendor** `[People]`
   - Award **per package**, or **per line if split** across multiple vendors.
3. **PO software** `[Out of Scope]`
   - Handoff boundary; PO creation is handled in separate software outside this system.

### Phase 6: Pricing Intelligence (`Price history`)
1. **Price history** `[Software]`
   - Automatically records **item-wise rates** from saved quotes.
   - Surfaces historical rates when working on **new packages**.

---

## 4. Core Domain Entities (Derived for Web App Design)

When building the website, the UI and data model should center around these core entities:
- **User & Role** (Admin, Design & techno-commercial team, Purchase team, Vendor)
- **Project** (Container for BOQ, RFQs, Quotes, Vendor Selections)
- **BOQ & BOQ Line Items** (`item description`, `quantity`, `unit`, `package`, validation status/errors)
- **Package** (Group of BOQ lines from `package` column or copy-pasted directly)
- **RFQ** (`unique RFQ code`, linked `packages`, invited `vendors`, `due date`, status)
- **Quote & Quote Version** (Matched by `RFQ code`, `channel`: Portal/Email/WhatsApp, `version number`, line-item `rates`, `totals`, timestamp)
- **Vendor Selection / Award** (`package-level` or `split line-level` assignment)
- **Price History Entry** (`item`, `unit`, `rate`, `vendor`, `project/RFQ reference`, `date`)

---

## 5. Implemented Website Architecture
- **Backend (`backend/`):** Python 3.13 + FastAPI + SQLite (`rfq_system.db`) + `openpyxl` for real `.xlsx` template generation/parsing, BOQ row validation (`quantity`, `unit`, `package`), AI-assisted BOQ brief extraction, quote versioning, and automatic item-wise price history updates.
- **Frontend (`frontend/`):** TypeScript + React + Vite + Tailwind CSS v4 + Framer Motion, styled around `DESIGN-anthropic.md`, `DESIGN-apple.md`, and `DESIGN-airbnb.md` (warm ivory `#faf9f5` canvas, oat `#f5f4ed` cards, hairline rules, Sans + Serif + Mono typography, Rausch `#ff385c` primary CTA, tactile micro-press animations, and alternating near-black `#141413` contrast bands).
- **Local Dev URLs:** Backend `http://127.0.0.1:8000` (proxied at `/api`), Frontend `http://127.0.0.1:5173`.
