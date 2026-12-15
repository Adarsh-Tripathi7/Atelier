# Atelier RFQ — Interior Procurement & Rate Intelligence

An editorial-grade Request for Quotation (RFQ) web platform built for interior design and fit-out companies, implementing the end-to-end procurement workflow from team onboarding through vendor selection and item-wise price history.

## Features
- **Admin & Project Setup:** Onboard team members & vendors across roles, create projects, and choose a BOQ intake route.
- **Three BOQ Intake Routes:**
  1. *Copy-paste a package* (fast-track straight to RFQ)
  2. *Upload Excel BOQ* (real `.xlsx` template download, row validation on `quantity`, `unit`, `package`, inline error report & re-upload loop)
  3. *Create BOQ with AI upload* (parse briefs/CSVs/Excel into drafted BOQ rows)
- **Auto-Packaging:** Groups validated BOQ rows by the `package` column.
- **One-Click RFQ Excel Dispatch & Auto-Capture:** Export vendor-ready `.xlsx` workbooks with embedded RFQ codes, send via **Email** or **WhatsApp** in one click, and upload returned vendor `.xlsx` replies to auto-capture the RFQ code and line rates with full version history.
- **Quote Comparison & Split-Line Awarding:** Side-by-side comparison highlighting the best overall quote and lowest rate per line item, with **Per Package** or **Split Per Line** vendor selection.
- **Item-Wise Price History:** Automatically updated from saved quotes and surfaced as rate benchmarks when drafting new packages.

## Dual-Mode Architecture
- **GitHub Pages / Static Mode:** Runs 100% in the browser using SheetJS (`xlsx`) for Excel generation/parsing and `localStorage` for persistence—zero backend required.
- **Local Full-Stack Mode:** Automatically connects to the Python FastAPI + SQLite + `openpyxl` backend when running locally (`uvicorn main:app --port 8000`).

## Local Development
```bash
# Backend (optional — browser engine runs automatically if backend is off)
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install fastapi uvicorn openpyxl python-multipart pydantic
.venv/Scripts/uvicorn main:app --reload --port 8000

# Frontend
cd frontend
npm install
npm run dev
```
