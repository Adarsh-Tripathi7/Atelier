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
- **Vendor Selection / Award & Purchase Orders** (`package-level` or `split line-level` assignment -> auto-generated per-vendor `PO-2026-xxx` workbook `.xlsx`, GST subtotal/grand total, and vendor acknowledgement)
- **Notifications** (Role/user-scoped in-app Bell feed, unread toast popups, and out-of-app `window.Notification` desktop alerts)
- **Price History Entry** (`item`, `unit`, `rate`, `vendor`, `project/RFQ reference`, `date`)

---

## 5. Implemented Website Architecture (Current State)
- **Backend (`backend/`):** Python 3.13 + FastAPI + **Dual SQLite / PostgreSQL (`DATABASE_URL` via `psycopg[binary]`)** + `openpyxl` + `fpdf2` (`main.py`, `db.py`, `boq_engine.py`, `auth.py`, `billing.py`, `integrations.py`). Supports real `.xlsx` template generation/parsing, vector `.pdf` Purchase Orders & Invoices, BOQ validation (`quantity`, `unit`, `package`), AI BOQ extraction (deterministic parser + optional Gemini API via `GEMINI_API_KEY`), one-click RFQ `.xlsx` export & auto-capture, scrypt password hashing + HMAC tokens, forgot/reset password codes, Google Identity Services verification, and multi-tenant + single-client billing/portals.
- **Frontend (`frontend/`):** TypeScript + React 19 + Vite 8 + Tailwind CSS v4 + Framer Motion (`Plus Jakarta Sans`, `Fraunces`, `IBM Plex Mono`), with **session-locked dual execution mode** (`api.ts` connects to `https://atelier-65tl.onrender.com` on GitHub Pages with cold-start retry, or standalone SheetJS + `localStorage` engine if offline/?`api=local`) and **hash-based multi-page routing** (`#/` Product Home, `#/features` Workflow, `#/pricing` Plans, `#/signin`, `#/signup`, and `#/overview`, `#/boq`, `#/rfqs`, `#/price-history`, `#/settings`, `#/billing`, `#/client-portal`, `#/vendor-portal`, `#/founder` with full browser Back/Forward history).
- **Executive UX Flow (5 Clean Studio Tabs):**
  - `Overview` (`WorkflowOverview.tsx`): Smart 4-stage project stepper (`Project & Vendors` → `BOQ & Packaging` → `RFQs & Quotes` → `Vendor Selection`), contextual Next Action card, 4 KPIs, and collapsible 6-stage reference diagram.
  - `BOQ & Packages` (`BoqStudio.tsx`): Quick Paste, drag-and-drop Excel Upload (`FileDropZone.tsx`), **In-App BOQ Sheet** (6-column interactive spreadsheet matching Excel with `Ctrl+V` multi-row paste, `.xlsx` export & live Price History hints), Brief/AI Reader, inline validation table with unit & package `<datalist>` pickers, and direct **Create RFQ →** pre-fill buttons on every package card.
  - `RFQs & Quotes` (`PurchaseWorkspace.tsx`): Focused 3-stage RFQ stepper (`1. Send to Vendors` · `2. Collect Quotes` via drag-and-drop `.xlsx` · `3. Compare & Award`), styled confirmation popups (`ConfirmDialog.tsx`), automatic per-vendor **Purchase Order (`PO-2026-xxx`)** generation on confirmation (supports both package & split-line awards, downloadable `.pdf`, award locking once vendor acknowledges, live vendor acknowledgement status & note, plus ERP handoff JSON export).
  - `Price History` (`PriceHistoryView.tsx`): Searchable item-wise benchmark archive.
  - `Studio & Settings` (`AdminWorkspace.tsx`, `BillingPortalsView.tsx`, `ClientPortalView.tsx`): Modal-driven `New Project` and `Add Member / Vendor` workflows (setting individual teammate & vendor login email, password, and granular permission flags + copy-credentials banner + `Set Password` + `Permissions` modal), subscription & client portal links, downloadable **Tax Invoice `.pdf`** receipts, and client view preview.
  - `Live Reverse-Auction & PO Vendor Portal` (`VendorHubPortal.tsx` at `#/vendor-portal`): Logged-in vendors toggle between **Open RFQs** (every business RFQ, competing bids ranked L1/L2/L3, Current Best Bid overall & per BOQ line item, `.xlsx` bid upload) and **My Purchase Orders** (every PO awarded to that vendor with itemized breakdown, GST total, `.pdf` download, and **Acknowledge Purchase Order** confirmation back to the studio).
  - `In-App & Out-of-App Notifications` (`NotificationCenter.tsx`): Header Bell feed with unread badge, mark-read controls, bottom-right live toast banner, 15s background polling against FastAPI (`GET /api/notifications`), and one-click **Enable Desktop Alerts** (`window.Notification` Web API) so both vendors (when a PO is issued) and studios (when a PO is acknowledged) receive in-app and OS desktop alerts.
- **Visual System & Theme (`frontend/src/index.css` & `frontend/src/theme.tsx`):**
  - **Light mode:** `AntiqueWhite` (`#faebd7`) canvas, pure `#ffffff` elevated cards, `#f5e6d3` parchment accents, hairline borders, Rausch (`#ff385c`) CTA, Apple-inspired pill controls & tactile press interactions.
  - **Dark mode:** Deep obsidian (`#111112`) canvas, `#1c1c1e` cards, `#232326` secondary containers, warm gold `#fde68a` Moon / `#1d1d1f` Sun toggle (`ThemeToggle.tsx`), crisp `#f5f5f7` primary text, `#2997ff` links, and dark semantic status badges.
  - **Brand Identity:** Custom geometric `AtelierLogo.tsx` (architectural drafting A-monogram) + custom `favicon.svg` in browser tab.

---

## 6. SaaS Multi-Tenancy, Portals & Auth Design
- **Authentication (`AuthGate.tsx`):**
  - Standard entry (`/`): Sign In with email/password, Create Account (Studio / Single-Client org provisioning + password strength meter), Google Sign-In (`VITE_GOOGLE_CLIENT_ID` live OAuth or preview modal), Forgot/Reset Password (6-digit code), and isolated sandbox preview buttons (Multi-Client Agency vs. Single-Client Workspace).
- **Strict Tenant & Role Isolation & Payment Gating (`App.tsx`, `PaywallGate.tsx`, `FounderAccessView.tsx`):**
    - Regular logins see ONLY their own organization (`mode: 'tenant'`), scoped navigation by role (`Admin`, `Design & Techno-Commercial`, `Purchase`, `Client`), and never see internal Founder controls or other subscriber studios.
    - New workspace signups default to `subscription_status: 'pending_payment'` (`access_granted: 0`). Backend endpoints (`_require_active_access` -> HTTP `402`) and `localEngine.ts` (`requireActiveAccess`) block workspace mutations until paid/verified, while `PaywallGate.tsx` handles Card/Razorpay/Stripe checkout (`STRIPE_SECRET_KEY`, `RAZORPAY_KEY_ID` live adapters or instant checkout mode) and UPI/NEFT UTR reference submission (`ATELIER_UPI_ID`).
    - Founder / Super-Admin Console is accessible at `?founder=1` (`FounderAccessView.tsx` under **Client Access & Revenue**): tracks MRR/active/pending/suspended studios, approves UTR/bank transfers, grants or suspends workspace access (`POST /api/founder/orgs/{org_id}/access`), and provisions paying client studios (`POST /api/founder/provision-client`).
  - **Isolated Client Portal (`?portal=<slug>&token=<token>`):** Dedicated client-facing page showing project summary, quote comparison (respecting `show_vendor_names` anonymization and `show_unit_rates` toggles), and client commercial sign-off approval without exposing agency navigation.
  - **Isolated Vendor Magic Link (`?vendor_token=<token>`):** Dedicated vendor quote portal locked strictly to one RFQ code and that vendor's own revision history (competitor bids never exposed).
- **Seeded Demo Accounts (password: `atelier2026`):**
  - Multi-Client Agency (`org-meridian` — *Atelier Meridian Studio*): `meera@ateliermeridian.in` (Admin / Business), `aarav@ateliermeridian.in` (Design), `vikram@ateliermeridian.in` (Purchase), `bids@kalawood.in` (Vendor), `rohan@meridianhospitality.in` (Client)
  - Single-Client Workspace (`org-kora` — *Kora Hospitality*): `ananya@korahospitality.in` (Admin)

---

## 7. Deployment, Verification & Resuming in a New Session
- **GitHub Repo & Live Site:**
  - Repo: `https://github.com/Adarsh-Tripathi7/Atelier.git` (`main` branch)
  - GitHub Pages (built to `docs/` with `.nojekyll` & Vite `base: './'`): `https://adarsh-tripathi7.github.io/Atelier/`
- **Local Startup Commands (after restarting laptop):**
  - Backend: `cd backend ; .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload`
  - Frontend: `cd frontend ; npm run dev -- --host 127.0.0.1 --port 5173`
- **Production Build & GitHub Pages Sync:**
  - `cd frontend ; npm run build` -> copy `frontend/dist` to `docs/` -> ensure `docs/.nojekyll` exists -> commit & `git push origin main`.
- **Cloud Backend & Persistent PostgreSQL (`render.yaml`, `Dockerfile`, `DATABASE_URL`):**
  1. **Deploy API:** Connect `Adarsh-Tripathi7/Atelier` on Render using root [Dockerfile](Dockerfile) / [render.yaml](render.yaml).
  2. **Connect Free Persistent PostgreSQL (Neon / Supabase):** Create a free PostgreSQL database on Neon (`neon.tech`) or Supabase, copy its connection string (`postgresql://...`), and add `DATABASE_URL` in Render **Environment Variables**. Once `DATABASE_URL` is set, [db.py](backend/db.py) automatically initializes all 16 tables in PostgreSQL (and seeds initial demo data if empty) so RFQs, BOQs, quotes, and Purchase Orders persist permanently across deploys and restarts. Without `DATABASE_URL`, it falls back cleanly to SQLite (`ATELIER_DB_PATH`).
- **How to Continue Next Session:**
  1. Reopen this Antigravity conversation from conversation history **OR** start a new chat in `c:\Users\Ashish Tripathi\Desktop\DESIGN` and tell the agent: **`"Read @Agent.md and continue from where we left off."`**
  2. Next actions / optional enhancements you can tackle anytime:
     - Paste your free Neon / Supabase `DATABASE_URL` into Render Environment Variables so cloud data persists across deploys (`https://atelier-65tl.onrender.com/api/health` -> `"database": "postgresql"`).
     - Optional: add Netlify (`netlify.toml` + `.netlify.app` cloud API check in `api.ts`) or configure live `.env` keys (`RESEND_API_KEY`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `GEMINI_API_KEY`, `STRIPE_SECRET_KEY`, `RAZORPAY_KEY_ID`, `VITE_GOOGLE_CLIENT_ID`).

