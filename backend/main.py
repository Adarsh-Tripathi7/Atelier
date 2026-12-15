import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from boq_engine import (
    ai_draft_boq_from_file,
    generate_excel_template,
    generate_rfq_excel,
    normalize_key,
    parse_excel_boq,
    parse_filled_rfq_excel,
    validate_rows,
)
from db import get_conn, init_db, row_to_dict, rows_to_dicts

app = FastAPI(title="Atelier RFQ System API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup_event() -> None:
    init_db()


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# --- Pydantic Schemas ---

class UserCreate(BaseModel):
    name: str
    email: str
    role: str
    specialty: str = ""
    company: str = "Atelier Meridian"


class ProjectCreate(BaseModel):
    name: str
    client: str
    location: str
    area_sqft: int = 2500
    boq_route: str = "excel"
    created_by: str = "u-admin-1"


class CopyPasteLine(BaseModel):
    item_code: str = ""
    description: str
    specification: str = ""
    quantity: float
    unit: str


class CopyPastePackageCreate(BaseModel):
    package_name: str
    lines: List[CopyPasteLine]


class RevalidateRow(BaseModel):
    id: str
    item_code: str = ""
    description: str
    specification: str = ""
    quantity: Optional[Any] = None
    unit: str = ""
    package_name: str = ""


class RevalidatePayload(BaseModel):
    rows: List[RevalidateRow]


class RfqCreate(BaseModel):
    title: str
    package_ids: List[str]
    vendor_ids: List[str]
    due_date: str
    notes: str = ""


class QuoteItemInput(BaseModel):
    boq_item_id: str
    unit_rate: float
    lead_time_days: int = 14
    remarks: str = ""


class QuoteSubmit(BaseModel):
    rfq_code: str
    vendor_id: str
    channel: str  # Portal | Email | WhatsApp
    notes: str = ""
    items: List[QuoteItemInput]


class SelectionItem(BaseModel):
    package_id: str
    boq_item_id: Optional[str] = None
    vendor_id: str
    quote_id: str
    awarded_amount: float


class SelectionCreate(BaseModel):
    rfq_id: str
    mode: str  # package | split_line
    awards: List[SelectionItem]


# --- Helper Builders ---

def _build_project_bundle(project_id: str) -> Dict[str, Any]:
    conn = get_conn()
    proj = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found")

    packages = rows_to_dicts(
        conn.execute("SELECT * FROM packages WHERE project_id = ? ORDER BY created_at ASC", (project_id,)).fetchall()
    )
    boq_items = rows_to_dicts(
        conn.execute("SELECT * FROM boq_items WHERE project_id = ? ORDER BY row_number ASC, created_at ASC", (project_id,)).fetchall()
    )
    rfqs_raw = rows_to_dicts(
        conn.execute("SELECT * FROM rfqs WHERE project_id = ? ORDER BY created_at DESC", (project_id,)).fetchall()
    )
    rfqs = []
    for r in rfqs_raw:
        r["package_ids"] = json.loads(r.pop("package_ids_json"))
        r["vendor_ids"] = json.loads(r.pop("vendor_ids_json"))
        quotes = rows_to_dicts(
            conn.execute(
                """SELECT q.*, u.name as vendor_name, u.avatar_initials as vendor_initials, u.specialty as vendor_specialty
                   FROM quotes q JOIN users u ON q.vendor_id = u.id
                   WHERE q.rfq_id = ? ORDER BY q.submitted_at DESC""",
                (r["id"],),
            ).fetchall()
        )
        for q in quotes:
            q["items"] = rows_to_dicts(
                conn.execute("SELECT * FROM quote_items WHERE quote_id = ?", (q["id"],)).fetchall()
            )
        r["quotes"] = quotes
        rfqs.append(r)

    selections = rows_to_dicts(
        conn.execute(
            """SELECT s.*, u.name as vendor_name, p.name as package_name
               FROM selections s
               JOIN users u ON s.vendor_id = u.id
               LEFT JOIN packages p ON s.package_id = p.id
               WHERE s.project_id = ? ORDER BY s.selected_at DESC""",
            (project_id,),
        ).fetchall()
    )

    error_report = [
        {
            "id": item["id"],
            "row_number": item["row_number"],
            "item_code": item["item_code"],
            "description": item["description"] or "(empty)",
            "error": item["validation_error"],
        }
        for item in boq_items
        if item["validation_status"] == "error"
    ]

    conn.close()
    return {
        "project": row_to_dict(proj),
        "packages": packages,
        "boq_items": boq_items,
        "error_report": error_report,
        "rfqs": rfqs,
        "selections": selections,
    }


# --- Endpoints ---

@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "engine": "Python FastAPI + SQLite + openpyxl"}


@app.get("/api/bootstrap")
def bootstrap(project_id: Optional[str] = None) -> Dict[str, Any]:
    conn = get_conn()
    users = rows_to_dicts(conn.execute("SELECT * FROM users ORDER BY created_at ASC").fetchall())
    projects = rows_to_dicts(conn.execute("SELECT * FROM projects ORDER BY created_at ASC").fetchall())
    history = rows_to_dicts(conn.execute("SELECT * FROM price_history ORDER BY recorded_at DESC").fetchall())
    conn.close()

    active_id = project_id or (projects[0]["id"] if projects else None)
    active_bundle = _build_project_bundle(active_id) if active_id else None

    return {
        "users": users,
        "projects": projects,
        "active_project": active_bundle,
        "price_history": history,
    }


@app.post("/api/users")
def create_user(payload: UserCreate) -> Dict[str, Any]:
    conn = get_conn()
    uid = f"u-{uuid.uuid4().hex[:8]}"
    parts = [p[0].upper() for p in payload.name.strip().split() if p]
    initials = "".join(parts[:2]) or "TM"
    created = now_iso()
    conn.execute(
        "INSERT INTO users (id, name, email, role, specialty, company, avatar_initials, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (uid, payload.name.strip(), payload.email.strip(), payload.role, payload.specialty.strip(), payload.company.strip(), initials, created),
    )
    conn.commit()
    user = row_to_dict(conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone())
    conn.close()
    return user


@app.post("/api/projects")
def create_project(payload: ProjectCreate) -> Dict[str, Any]:
    conn = get_conn()
    pid = f"proj-{uuid.uuid4().hex[:8]}"
    created = now_iso()
    conn.execute(
        "INSERT INTO projects (id, name, client, location, area_sqft, boq_route, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (pid, payload.name.strip(), payload.client.strip(), payload.location.strip(), payload.area_sqft, payload.boq_route, "BOQ Intake", payload.created_by, created),
    )
    conn.commit()
    conn.close()
    return _build_project_bundle(pid)


@app.get("/api/projects/{project_id}")
def get_project(project_id: str) -> Dict[str, Any]:
    return _build_project_bundle(project_id)


@app.get("/api/boq/template.xlsx")
def download_clean_template() -> Response:
    content = generate_excel_template(with_errors=False)
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Atelier_BOQ_Template.xlsx"'},
    )


@app.get("/api/boq/sample-with-errors.xlsx")
def download_error_sample() -> Response:
    content = generate_excel_template(with_errors=True)
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Atelier_BOQ_Sample_With_Errors.xlsx"'},
    )


@app.post("/api/projects/{project_id}/boq/copy-paste")
def copy_paste_package(project_id: str, payload: CopyPastePackageCreate) -> Dict[str, Any]:
    """Route A: Fast-track copy-paste a package directly into ready Package (bypasses validation)."""
    if not payload.package_name.strip() or not payload.lines:
        raise HTTPException(status_code=400, detail="Package name and at least one line item are required.")

    conn = get_conn()
    pkg_id = f"pkg-{uuid.uuid4().hex[:8]}"
    created = now_iso()
    conn.execute(
        "INSERT INTO packages (id, project_id, name, source_route, status, created_at) VALUES (?, ?, ?, 'copy_paste', 'ready', ?)",
        (pkg_id, project_id, payload.package_name.strip(), created),
    )
    for idx, line in enumerate(payload.lines, start=1):
        bid = f"boq-{uuid.uuid4().hex[:8]}"
        code = line.item_code.strip() or f"CP-{idx:02d}"
        conn.execute(
            """INSERT INTO boq_items
            (id, project_id, package_id, source_route, item_code, description, specification, quantity, unit, package_name, validation_status, validation_error, row_number, created_at)
            VALUES (?, ?, ?, 'copy_paste', ?, ?, ?, ?, ?, ?, 'bypassed', '', ?, ?)""",
            (bid, project_id, pkg_id, code, line.description.strip(), line.specification.strip(), line.quantity, line.unit.strip(), payload.package_name.strip(), idx, created),
        )
    conn.execute("UPDATE projects SET boq_route = 'copy_paste', status = 'Packages Ready' WHERE id = ?", (project_id,))
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


@app.post("/api/projects/{project_id}/boq/excel-upload")
async def upload_excel_boq(project_id: str, file: UploadFile = File(...)) -> Dict[str, Any]:
    """Route B: Upload Excel BOQ -> Validate rows."""
    content = await file.read()
    try:
        validated, _ = parse_excel_boq(content)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse Excel file: {exc}")

    _store_validated_boq(project_id, validated, "excel")
    return _build_project_bundle(project_id)


@app.post("/api/projects/{project_id}/boq/ai-upload")
async def upload_ai_boq(
    project_id: str,
    file: Optional[UploadFile] = File(None),
    raw_text: Optional[str] = Form(None),
) -> Dict[str, Any]:
    """Route C: AI reads a file or raw brief, drafts lines, and runs Validate rows."""
    if file is not None:
        content = await file.read()
        filename = file.filename or "brief.txt"
    elif raw_text and raw_text.strip():
        content = raw_text.encode("utf-8")
        filename = "brief.txt"
    else:
        raise HTTPException(status_code=400, detail="Provide a file or brief text for AI BOQ drafting.")

    validated, _ = ai_draft_boq_from_file(filename, content)
    if not validated:
        raise HTTPException(status_code=400, detail="AI could not extract BOQ lines from the provided input.")

    _store_validated_boq(project_id, validated, "ai_upload")
    return _build_project_bundle(project_id)


def _store_validated_boq(project_id: str, validated: List[Dict[str, Any]], route: str) -> None:
    conn = get_conn()
    # Replace un-packaged staged items for clean re-upload loop
    conn.execute("DELETE FROM boq_items WHERE project_id = ? AND package_id IS NULL", (project_id,))
    created = now_iso()
    for item in validated:
        bid = f"boq-{uuid.uuid4().hex[:8]}"
        conn.execute(
            """INSERT INTO boq_items
            (id, project_id, package_id, source_route, item_code, description, specification, quantity, unit, package_name, validation_status, validation_error, row_number, created_at)
            VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                bid,
                project_id,
                route,
                item["item_code"],
                item["description"],
                item["specification"],
                item["quantity"],
                item["unit"],
                item["package_name"],
                item["validation_status"],
                item["validation_error"],
                item["row_number"],
                created,
            ),
        )
    has_errors = any(i["validation_status"] == "error" for i in validated)
    new_status = "Validation Errors" if has_errors else "Validated — Ready to Package"
    conn.execute("UPDATE projects SET boq_route = ?, status = ? WHERE id = ?", (route, new_status, project_id))
    conn.commit()
    conn.close()


@app.put("/api/projects/{project_id}/boq/revalidate")
def revalidate_boq(project_id: str, payload: RevalidatePayload) -> Dict[str, Any]:
    """Fix validation errors inline and re-run Validate rows."""
    raw = [r.model_dump() for r in payload.rows]
    validated, _ = validate_rows(raw)
    conn = get_conn()
    for item in validated:
        conn.execute(
            """UPDATE boq_items
               SET item_code = ?, description = ?, specification = ?, quantity = ?, unit = ?, package_name = ?, validation_status = ?, validation_error = ?
               WHERE id = ? AND project_id = ?""",
            (
                item["item_code"],
                item["description"],
                item["specification"],
                item["quantity"],
                item["unit"],
                item["package_name"],
                item["validation_status"],
                item["validation_error"],
                item["id"],
                project_id,
            ),
        )
    has_errors = any(i["validation_status"] == "error" for i in validated)
    new_status = "Validation Errors" if has_errors else "Validated — Ready to Package"
    conn.execute("UPDATE projects SET status = ? WHERE id = ?", (new_status, project_id))
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


@app.post("/api/projects/{project_id}/packages/create")
def create_packages_from_boq(project_id: str) -> Dict[str, Any]:
    """Create packages from the package column of valid, unpackaged BOQ rows."""
    conn = get_conn()
    unassigned = rows_to_dicts(
        conn.execute(
            "SELECT * FROM boq_items WHERE project_id = ? AND package_id IS NULL",
            (project_id,),
        ).fetchall()
    )
    if not unassigned:
        conn.close()
        raise HTTPException(status_code=400, detail="No unpackaged BOQ items to group.")

    if any(i["validation_status"] == "error" for i in unassigned):
        conn.close()
        raise HTTPException(status_code=400, detail="Resolve all BOQ row validation errors before creating packages.")

    created = now_iso()
    existing_pkgs = {
        p["name"].lower(): p["id"]
        for p in rows_to_dicts(conn.execute("SELECT * FROM packages WHERE project_id = ?", (project_id,)).fetchall())
    }

    for item in unassigned:
        pkg_name = item["package_name"].strip()
        key = pkg_name.lower()
        if key not in existing_pkgs:
            pkg_id = f"pkg-{uuid.uuid4().hex[:8]}"
            conn.execute(
                "INSERT INTO packages (id, project_id, name, source_route, status, created_at) VALUES (?, ?, ?, ?, 'ready', ?)",
                (pkg_id, project_id, pkg_name, item["source_route"], created),
            )
            existing_pkgs[key] = pkg_id
        conn.execute("UPDATE boq_items SET package_id = ? WHERE id = ?", (existing_pkgs[key], item["id"]))

    conn.execute("UPDATE projects SET status = 'Packages Ready' WHERE id = ?", (project_id,))
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


@app.post("/api/projects/{project_id}/rfqs")
def create_rfq(project_id: str, payload: RfqCreate) -> Dict[str, Any]:
    """Purchase team creates RFQ with packages, vendors, due date, and unique RFQ code."""
    if not payload.package_ids or not payload.vendor_ids:
        raise HTTPException(status_code=400, detail="Select at least one package and one vendor.")

    conn = get_conn()
    count = conn.execute("SELECT COUNT(*) FROM rfqs").fetchone()[0]
    rfq_code = f"RFQ-2026-{104 + count + 1}"
    # Ensure uniqueness
    while conn.execute("SELECT 1 FROM rfqs WHERE rfq_code = ?", (rfq_code,)).fetchone():
        count += 1
        rfq_code = f"RFQ-2026-{104 + count + 1}"

    rid = f"rfq-{uuid.uuid4().hex[:8]}"
    created = now_iso()
    conn.execute(
        "INSERT INTO rfqs (id, project_id, rfq_code, title, package_ids_json, vendor_ids_json, due_date, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)",
        (rid, project_id, rfq_code, payload.title.strip(), json.dumps(payload.package_ids), json.dumps(payload.vendor_ids), payload.due_date, payload.notes.strip(), created),
    )
    for pid in payload.package_ids:
        conn.execute("UPDATE packages SET status = 'rfq_issued' WHERE id = ?", (pid,))
    conn.execute("UPDATE projects SET status = 'RFQ Issued' WHERE id = ?", (project_id,))
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


@app.get("/api/rfqs/{rfq_id}/rfq.xlsx")
def download_rfq_excel(rfq_id: str, prefill: bool = False) -> Response:
    """Export an RFQ as a vendor-ready Excel workbook containing the unique RFQ code."""
    conn = get_conn()
    rfq_row = conn.execute("SELECT * FROM rfqs WHERE id = ?", (rfq_id,)).fetchone()
    if not rfq_row:
        conn.close()
        raise HTTPException(status_code=404, detail="RFQ not found")
    rfq = row_to_dict(rfq_row)
    project = row_to_dict(conn.execute("SELECT * FROM projects WHERE id = ?", (rfq["project_id"],)).fetchone())
    pkg_ids = json.loads(rfq["package_ids_json"])
    placeholders = ",".join("?" for _ in pkg_ids)
    packages = rows_to_dicts(conn.execute(f"SELECT * FROM packages WHERE id IN ({placeholders})", pkg_ids).fetchall())
    items = rows_to_dicts(
        conn.execute(f"SELECT * FROM boq_items WHERE package_id IN ({placeholders}) ORDER BY row_number ASC", pkg_ids).fetchall()
    )
    prefill_rates: Optional[Dict[str, float]] = None
    if prefill:
        prefill_rates = {it["id"]: round(float(750 + idx * 125), 2) for idx, it in enumerate(items)}
    conn.close()

    content = generate_rfq_excel(rfq, project, packages, items, prefill_rates=prefill_rates)
    suffix = "_Filled_Sample" if prefill else ""
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{rfq["rfq_code"]}{suffix}.xlsx"'},
    )


@app.post("/api/quotes/upload-excel")
async def upload_quote_excel(
    file: UploadFile = File(...),
    vendor_id: str = Form(...),
    channel: str = Form("Email"),
    notes: str = Form(""),
) -> Dict[str, Any]:
    """Auto-capture RFQ code and line rates from a vendor's returned RFQ Excel file."""
    content = await file.read()
    try:
        parsed = parse_filled_rfq_excel(content)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    rfq_code = parsed["rfq_code"]
    conn = get_conn()
    rfq_row = conn.execute("SELECT * FROM rfqs WHERE UPPER(rfq_code) = UPPER(?)", (rfq_code,)).fetchone()
    if not rfq_row:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Auto-detected '{rfq_code}' in Excel, but no matching RFQ exists.")
    rfq_dict = row_to_dict(rfq_row)
    pkg_ids = json.loads(rfq_dict["package_ids_json"])
    placeholders = ",".join("?" for _ in pkg_ids)
    rfq_boq_items = rows_to_dicts(
        conn.execute(f"SELECT * FROM boq_items WHERE package_id IN ({placeholders})", pkg_ids).fetchall()
    )
    conn.close()

    by_id = {b["id"]: b for b in rfq_boq_items}
    by_code = {b["item_code"].lower(): b for b in rfq_boq_items}
    by_desc = {b["description"].lower(): b for b in rfq_boq_items}

    quote_items: List[QuoteItemInput] = []
    for row in parsed["items"]:
        matched = (
            by_id.get(row["boq_item_id"])
            or by_code.get(row["item_code"].lower())
            or by_desc.get(row["description"].lower())
        )
        if matched:
            quote_items.append(
                QuoteItemInput(
                    boq_item_id=matched["id"],
                    unit_rate=row["unit_rate"],
                    lead_time_days=row["lead_time_days"],
                    remarks=row["remarks"],
                )
            )

    if not quote_items:
        raise HTTPException(status_code=400, detail=f"Detected {rfq_code}, but could not match Excel rows to RFQ line items.")

    submit_payload = QuoteSubmit(
        rfq_code=rfq_code,
        vendor_id=vendor_id,
        channel=channel,
        notes=notes or f"Auto-captured from returned Excel ({file.filename})",
        items=quote_items,
    )
    bundle = submit_quote(submit_payload)
    return {
        "captured_rfq_code": rfq_code,
        "captured_items_count": len(quote_items),
        "bundle": bundle,
    }


@app.post("/api/quotes/submit")
def submit_quote(payload: QuoteSubmit) -> Dict[str, Any]:
    """Vendor responds via Portal, Email, or WhatsApp -> Save quote matched by RFQ code, keeping all versions + feeding Price history."""
    conn = get_conn()
    rfq = conn.execute("SELECT * FROM rfqs WHERE UPPER(rfq_code) = UPPER(?)", (payload.rfq_code.strip(),)).fetchone()
    if not rfq:
        conn.close()
        raise HTTPException(status_code=404, detail=f"No RFQ matched code '{payload.rfq_code}'")

    rfq_dict = row_to_dict(rfq)
    # Check due date
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if rfq_dict["due_date"] < today_str and rfq_dict["status"] != "open":
        conn.close()
        raise HTTPException(status_code=400, detail=f"RFQ {rfq_dict['rfq_code']} is past its due date ({rfq_dict['due_date']}).")

    vendor = conn.execute("SELECT * FROM users WHERE id = ?", (payload.vendor_id,)).fetchone()
    if not vendor:
        conn.close()
        raise HTTPException(status_code=404, detail="Vendor not found.")
    vendor_dict = row_to_dict(vendor)

    project = row_to_dict(conn.execute("SELECT * FROM projects WHERE id = ?", (rfq_dict["project_id"],)).fetchone())

    # Determine next version for this vendor on this RFQ
    max_ver = conn.execute(
        "SELECT COALESCE(MAX(version), 0) FROM quotes WHERE rfq_id = ? AND vendor_id = ?",
        (rfq_dict["id"], payload.vendor_id),
    ).fetchone()[0]
    next_ver = int(max_ver) + 1

    # Mark prior versions as non-latest (versions kept!)
    conn.execute(
        "UPDATE quotes SET is_latest = 0 WHERE rfq_id = ? AND vendor_id = ?",
        (rfq_dict["id"], payload.vendor_id),
    )

    qid = f"q-{uuid.uuid4().hex[:8]}"
    submitted = now_iso()
    total_amount = 0.0
    item_rows = []

    for qi in payload.items:
        boq_item = conn.execute("SELECT * FROM boq_items WHERE id = ?", (qi.boq_item_id,)).fetchone()
        if not boq_item:
            continue
        boq_dict = row_to_dict(boq_item)
        qty = float(boq_dict["quantity"] or 1)
        amt = round(qty * float(qi.unit_rate), 2)
        total_amount += amt
        item_rows.append((f"qi-{uuid.uuid4().hex[:8]}", qid, qi.boq_item_id, qi.unit_rate, amt, qi.lead_time_days, qi.remarks, boq_dict))

    conn.execute(
        "INSERT INTO quotes (id, rfq_id, rfq_code, vendor_id, version, channel, submitted_at, notes, total_amount, is_latest) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)",
        (qid, rfq_dict["id"], rfq_dict["rfq_code"], payload.vendor_id, next_ver, payload.channel, submitted, payload.notes.strip(), round(total_amount, 2)),
    )

    recorded_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for qi_id, q_id, b_id, rate, amt, lead, rem, boq_dict in item_rows:
        conn.execute(
            "INSERT INTO quote_items (id, quote_id, boq_item_id, unit_rate, amount, lead_time_days, remarks) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (qi_id, q_id, b_id, rate, amt, lead, rem),
        )
        # Feed Price History automatically on Save quote
        conn.execute(
            "INSERT INTO price_history (id, item_name, normalized_key, unit, rate, vendor_name, project_name, rfq_code, package_name, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                f"ph-{uuid.uuid4().hex[:8]}",
                boq_dict["description"],
                normalize_key(boq_dict["description"]),
                boq_dict["unit"] or "Nos",
                rate,
                vendor_dict["name"],
                project["name"],
                rfq_dict["rfq_code"],
                boq_dict["package_name"],
                recorded_date,
            ),
        )

    conn.execute("UPDATE projects SET status = 'Comparison Ready' WHERE id = ?", (rfq_dict["project_id"],))
    conn.commit()
    conn.close()
    return _build_project_bundle(rfq_dict["project_id"])


@app.post("/api/projects/{project_id}/selections")
def select_vendors(project_id: str, payload: SelectionCreate) -> Dict[str, Any]:
    """Select vendor per package or per line if split; marks PO handoff boundary."""
    if not payload.awards:
        raise HTTPException(status_code=400, detail="No vendor awards specified.")

    conn = get_conn()
    # Replace prior selection for this RFQ
    conn.execute("DELETE FROM selections WHERE rfq_id = ?", (payload.rfq_id,))
    selected_at = now_iso()

    for aw in payload.awards:
        sid = f"sel-{uuid.uuid4().hex[:8]}"
        conn.execute(
            """INSERT INTO selections
            (id, project_id, rfq_id, mode, package_id, boq_item_id, vendor_id, quote_id, awarded_amount, selected_at, handoff_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready_for_external_po')""",
            (sid, project_id, payload.rfq_id, payload.mode, aw.package_id, aw.boq_item_id, aw.vendor_id, aw.quote_id, aw.awarded_amount, selected_at),
        )
        conn.execute("UPDATE packages SET status = 'awarded' WHERE id = ?", (aw.package_id,))

    conn.execute("UPDATE rfqs SET status = 'awarded' WHERE id = ?", (payload.rfq_id,))
    conn.execute("UPDATE projects SET status = 'Vendor Selected (PO Outside Scope)' WHERE id = ?", (project_id,))
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


@app.get("/api/price-history")
def get_price_history(q: str = "") -> List[Dict[str, Any]]:
    conn = get_conn()
    if q.strip():
        like = f"%{q.strip().lower()}%"
        rows = rows_to_dicts(
            conn.execute(
                "SELECT * FROM price_history WHERE LOWER(item_name) LIKE ? OR LOWER(package_name) LIKE ? OR LOWER(vendor_name) LIKE ? ORDER BY recorded_at DESC",
                (like, like, like),
            ).fetchall()
        )
    else:
        rows = rows_to_dicts(conn.execute("SELECT * FROM price_history ORDER BY recorded_at DESC").fetchall())
    conn.close()
    return rows
