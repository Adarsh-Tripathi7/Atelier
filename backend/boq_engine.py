import csv
import io
import re
from typing import Any, Dict, List, Optional, Tuple

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

VALID_UNITS = {
    "sq.ft", "sqft", "sft", "r.ft", "rft", "sq.m", "sqm", "nos", "no",
    "set", "sets", "lot", "kg", "kgs", "ltr", "mtr", "m", "rmt", "pair", "unit", "units",
}


def normalize_key(text: str) -> str:
    cleaned = re.sub(r"\([^)]*\)", "", text.lower())
    cleaned = re.sub(r"[^a-z0-9\s-]", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def validate_single_row(row: Dict[str, Any], row_number: int) -> Tuple[str, str]:
    """Validate quantity, unit, package, and description per RFQ workflow spec."""
    errors: List[str] = []

    desc = str(row.get("description") or "").strip()
    if not desc:
        errors.append("Missing item description")

    raw_qty = row.get("quantity")
    if raw_qty is None or str(raw_qty).strip() == "":
        errors.append("Quantity is required")
    else:
        try:
            qty_val = float(str(raw_qty).replace(",", "").strip())
            if qty_val <= 0:
                errors.append("Quantity must be greater than 0")
        except ValueError:
            errors.append(f"Invalid numeric quantity '{raw_qty}'")

    unit = str(row.get("unit") or "").strip()
    if not unit:
        errors.append("Unit is missing (e.g. Sq.ft, Nos, R.ft, Set)")
    elif unit.lower() not in VALID_UNITS and len(unit) > 15:
        errors.append(f"Unrecognized unit '{unit}'")

    pkg = str(row.get("package_name") or "").strip()
    if not pkg:
        errors.append("Package column is required for auto-packaging")

    if errors:
        return "error", "; ".join(errors)
    return "valid", ""


def validate_rows(rows: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    validated: List[Dict[str, Any]] = []
    error_report: List[Dict[str, Any]] = []

    for idx, r in enumerate(rows, start=1):
        row_num = int(r.get("row_number") or idx + 1)
        status, err_msg = validate_single_row(r, row_num)
        qty_parsed = None
        if r.get("quantity") not in (None, ""):
            try:
                qty_parsed = float(str(r["quantity"]).replace(",", "").strip())
            except ValueError:
                qty_parsed = None

        item = {
            **r,
            "row_number": row_num,
            "quantity": qty_parsed,
            "unit": str(r.get("unit") or "").strip(),
            "package_name": str(r.get("package_name") or "").strip(),
            "description": str(r.get("description") or "").strip(),
            "specification": str(r.get("specification") or "").strip(),
            "item_code": str(r.get("item_code") or f"BOQ-{idx:02d}").strip(),
            "validation_status": status,
            "validation_error": err_msg,
        }
        validated.append(item)
        if status == "error":
            error_report.append(
                {
                    "row_number": row_num,
                    "item_code": item["item_code"],
                    "description": item["description"] or "(empty)",
                    "error": err_msg,
                }
            )
    return validated, error_report


def generate_excel_template(with_errors: bool = False) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "BOQ_Template"

    headers = ["Item Code", "Item Description", "Specification", "Quantity", "Unit", "Package"]
    header_fill = PatternFill(start_color="141413", end_color="141413", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FAF9F5")
    thin_border = Border(
        left=Side(style="thin", color="DEDCD1"),
        right=Side(style="thin", color="DEDCD1"),
        top=Side(style="thin", color="DEDCD1"),
        bottom=Side(style="thin", color="DEDCD1"),
    )

    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")

    if with_errors:
        sample_rows = [
            ["ST-101", "Italian Statuario Honed Marble Flooring", "20mm slab, epoxy grout & mirror polish", 920, "Sq.ft", "Stone & Flooring"],
            ["ST-102", "Brushed Brass Floor Transition Strips", "3mm x 12mm T-profile", "TBD", "R.ft", "Stone & Flooring"],
            ["JN-101", "Custom Fluted Walnut Reception Desk", "3200mm curved solid walnut + terrazzo top", 1, "", "Reception Joinery"],
            ["LT-101", "2700K Recessed Magnetic Track", "48V black anodized, DALI dimmable", 140, "R.ft", ""],
        ]
    else:
        sample_rows = [
            ["ST-101", "Italian Statuario Honed Marble Flooring", "20mm slab, epoxy grout & mirror polish", 920, "Sq.ft", "Stone & Flooring"],
            ["ST-102", "Brushed Brass Floor Transition Strips", "3mm x 12mm T-profile", 160, "R.ft", "Stone & Flooring"],
            ["JN-101", "Custom Fluted Walnut Reception Desk", "3200mm curved solid walnut + terrazzo top", 1, "Nos", "Reception Joinery"],
            ["LT-101", "2700K Recessed Magnetic Track", "48V black anodized, DALI dimmable", 140, "R.ft", "Architectural Lighting"],
        ]

    for row in sample_rows:
        ws.append(row)

    for r_idx in range(2, ws.max_row + 1):
        for c_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=r_idx, column=c_idx)
            cell.border = thin_border
            cell.alignment = Alignment(vertical="center")

    widths = [14, 42, 46, 14, 12, 26]
    for idx, w in enumerate(widths, start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(idx)].width = w

    ws.row_dimensions[1].height = 28

    notes = wb.create_sheet("Instructions")
    notes.append(["Atelier RFQ — Excel BOQ Template Instructions"])
    notes.append(["Required columns for validation: Quantity (numeric > 0), Unit (Sq.ft, R.ft, Nos, Set, Sq.m, Lot), Package."])
    notes.append(["Items sharing the same Package name are automatically grouped into one RFQ package after validation."])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def parse_excel_boq(file_bytes: bytes) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)
    ws = wb.active
    if ws is None or ws.max_row < 2:
        raise ValueError("Uploaded Excel file contains no BOQ data rows.")

    raw_headers = [str(cell.value or "").strip().lower() for cell in ws[1]]
    col_map: Dict[str, int] = {}
    for idx, h in enumerate(raw_headers):
        if "code" in h:
            col_map["item_code"] = idx
        elif "desc" in h or ("item" in h and "code" not in h):
            col_map.setdefault("description", idx)
        elif "spec" in h or "detail" in h:
            col_map["specification"] = idx
        elif "qty" in h or "quantity" in h:
            col_map["quantity"] = idx
        elif "unit" in h or "uom" in h:
            col_map["unit"] = idx
        elif "pack" in h or "category" in h or "trade" in h:
            col_map["package_name"] = idx

    extracted: List[Dict[str, Any]] = []
    for row_idx, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        if all(v is None or str(v).strip() == "" for v in row):
            continue

        def cell(key: str, fallback_idx: int) -> Any:
            idx = col_map.get(key, fallback_idx)
            return row[idx] if idx < len(row) else None

        extracted.append(
            {
                "row_number": row_idx,
                "item_code": cell("item_code", 0) or f"XL-{row_idx - 1:02d}",
                "description": cell("description", 1) or "",
                "specification": cell("specification", 2) or "",
                "quantity": cell("quantity", 3),
                "unit": cell("unit", 4) or "",
                "package_name": cell("package_name", 5) or "",
            }
        )

    if not extracted:
        raise ValueError("Uploaded Excel file contains no non-empty BOQ rows.")

    return validate_rows(extracted)


def _infer_package_from_text(text: str) -> str:
    low = text.lower()
    if any(k in low for k in ["veneer", "walnut", "oak", "credenza", "wardrobe", "cabinet", "joinery", "door", "baffle", "panelling", "ply"]):
        return "Architectural Joinery & Millwork"
    if any(k in low for k in ["light", "led", "track", "pendant", "lamp", "dali", "sconce", "chandelier", "luminaire"]):
        return "Architectural Lighting & Automation"
    if any(k in low for k in ["marble", "travertine", "terrazzo", "stone", "tile", "granite", "flooring", "cladding"]):
        return "Stone, Terrazzo & Wall Cladding"
    if any(k in low for k in ["sofa", "chair", "table", "lounger", "rug", "curtain", "drapery", "furniture", "boucle"]):
        return "Loose Furniture & Soft Furnishings"
    if any(k in low for k in ["glass", "partition", "acoustic", "aluminum", "glazing"]):
        return "Acoustic Glazing & Partitions"
    return ""


def ai_draft_boq_from_file(filename: str, content_bytes: bytes) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    lower_name = filename.lower()
    if lower_name.endswith(".xlsx"):
        return parse_excel_boq(content_bytes)

    text = content_bytes.decode("utf-8", errors="ignore")
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    extracted: List[Dict[str, Any]] = []

    if lower_name.endswith(".csv") or (len(lines) >= 2 and lines[0].count(",") >= 3):
        reader = csv.reader(io.StringIO(text))
        rows = list(reader)
        start = 1 if rows and any("desc" in c.lower() or "item" in c.lower() for c in rows[0]) else 0
        for idx, row in enumerate(rows[start:], start=start + 1):
            if not any(c.strip() for c in row):
                continue
            desc = row[0].strip() if len(row) > 0 else ""
            qty = row[1].strip() if len(row) > 1 else ""
            unit = row[2].strip() if len(row) > 2 else ""
            pkg = row[3].strip() if len(row) > 3 else _infer_package_from_text(desc)
            spec = row[4].strip() if len(row) > 4 else "AI-extracted from CSV brief"
            extracted.append(
                {
                    "row_number": idx,
                    "item_code": f"AI-{len(extracted) + 1:02d}",
                    "description": desc,
                    "specification": spec,
                    "quantity": qty,
                    "unit": unit,
                    "package_name": pkg,
                }
            )
        return validate_rows(extracted)

    qty_unit_re = re.compile(
        r"(?P<qty>\d+(?:[.,]\d+)?)\s*(?P<unit>sq\.?ft|sqft|sft|r\.?ft|rft|sq\.?m|sqm|nos|no|sets?|lots?|kgs?|mtrs?|rmt|pairs?|units?)\b",
        re.IGNORECASE,
    )

    current_pkg = ""
    for idx, line in enumerate(lines, start=1):
        pkg_match = re.match(r"^(?:#{1,3}\s*|package\s*:\s*)(.+)$", line, re.IGNORECASE)
        if pkg_match and not qty_unit_re.search(line):
            current_pkg = pkg_match.group(1).strip(" :-")
            continue

        clean_line = re.sub(r"^[-*•\d.)]+\s*", "", line).strip()
        if len(clean_line) < 4:
            continue

        m = qty_unit_re.search(clean_line)
        qty: Any = m.group("qty") if m else ""
        raw_unit = m.group("unit") if m else ""

        unit_map = {
            "sqft": "Sq.ft", "sq.ft": "Sq.ft", "sft": "Sq.ft",
            "rft": "R.ft", "r.ft": "R.ft", "rmt": "R.ft",
            "sqm": "Sq.m", "sq.m": "Sq.m",
            "nos": "Nos", "no": "Nos",
            "set": "Set", "sets": "Set",
            "lot": "Lot", "lots": "Lot",
        }
        unit = unit_map.get(raw_unit.lower(), raw_unit)

        desc_part = qty_unit_re.sub("", clean_line).strip(" :-—|,")
        spec = "Drafted by AI BOQ reader from project file"
        if " - " in desc_part:
            parts = desc_part.split(" - ", 1)
            desc_part, spec = parts[0].strip(), parts[1].strip()
        elif ":" in desc_part and len(desc_part.split(":", 1)[0]) < 60:
            parts = desc_part.split(":", 1)
            desc_part, spec = parts[0].strip(), parts[1].strip()

        inferred_pkg = current_pkg or _infer_package_from_text(clean_line)
        extracted.append(
            {
                "row_number": idx,
                "item_code": f"AI-{len(extracted) + 1:02d}",
                "description": desc_part,
                "specification": spec,
                "quantity": qty,
                "unit": unit,
                "package_name": inferred_pkg,
            }
        )

    return validate_rows(extracted)


def generate_rfq_excel(
    rfq: Dict[str, Any],
    project: Dict[str, Any],
    packages: List[Dict[str, Any]],
    items: List[Dict[str, Any]],
    prefill_rates: Optional[Dict[str, float]] = None,
) -> bytes:
    """Generate a vendor-ready RFQ Excel workbook with embedded RFQ code & line item IDs."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "RFQ_Quote_Sheet"

    dark_fill = PatternFill(start_color="141413", end_color="141413", fill_type="solid")
    oat_fill = PatternFill(start_color="F5F4ED", end_color="F5F4ED", fill_type="solid")
    input_fill = PatternFill(start_color="FFFDF5", end_color="FFFDF5", fill_type="solid")
    title_font = Font(name="Calibri", size=14, bold=True, color="FAF9F5")
    label_font = Font(name="Calibri", size=10, bold=True, color="5E5D59")
    val_font = Font(name="Calibri", size=11, bold=True, color="141413")
    header_font = Font(name="Calibri", size=10, bold=True, color="FAF9F5")
    thin_border = Border(
        left=Side(style="thin", color="DEDCD1"),
        right=Side(style="thin", color="DEDCD1"),
        top=Side(style="thin", color="DEDCD1"),
        bottom=Side(style="thin", color="DEDCD1"),
    )

    ws.merge_cells("A1:J1")
    ws["A1"] = f"ATELIER RFQ · REQUEST FOR QUOTATION ({rfq['rfq_code']})"
    ws["A1"].fill = dark_fill
    ws["A1"].font = title_font
    ws["A1"].alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 32

    pkg_names = ", ".join(p["name"] for p in packages)
    meta_rows = [
        ("RFQ Code", rfq["rfq_code"], "Project", project["name"]),
        ("Package(s)", pkg_names, "Due Date", rfq["due_date"]),
        ("Instructions", "Fill shaded columns (Unit Rate, Lead Time, Remarks) and reply via Email or WhatsApp.", "RFQ Title", rfq["title"]),
    ]
    for r_idx, (l1, v1, l2, v2) in enumerate(meta_rows, start=2):
        ws.cell(row=r_idx, column=1, value=l1).font = label_font
        ws.cell(row=r_idx, column=1).fill = oat_fill
        c1 = ws.cell(row=r_idx, column=2, value=v1)
        c1.font = val_font
        ws.merge_cells(start_row=r_idx, start_column=2, end_row=r_idx, end_column=5)

        ws.cell(row=r_idx, column=6, value=l2).font = label_font
        ws.cell(row=r_idx, column=6).fill = oat_fill
        c2 = ws.cell(row=r_idx, column=7, value=v2)
        c2.font = val_font
        ws.merge_cells(start_row=r_idx, start_column=7, end_row=r_idx, end_column=10)
        ws.row_dimensions[r_idx].height = 22

    headers = [
        "Ref ID",
        "Item Code",
        "Item Description",
        "Specification",
        "Quantity",
        "Unit",
        "Unit Rate (INR)",
        "Line Total (INR)",
        "Lead Time (Days)",
        "Vendor Remarks",
    ]
    header_row = 6
    ws.row_dimensions[header_row].height = 26
    for col_idx, h in enumerate(headers, start=1):
        cell = ws.cell(row=header_row, column=col_idx, value=h)
        cell.fill = dark_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")

    start_data_row = 7
    for idx, item in enumerate(items):
        r = start_data_row + idx
        qty = float(item.get("quantity") or 1)
        rate = prefill_rates.get(item["id"], "") if prefill_rates else ""

        vals = [
            item["id"],
            item["item_code"],
            item["description"],
            item.get("specification", ""),
            qty,
            item.get("unit", "Nos"),
            rate,
            f"=E{r}*G{r}",
            14 if prefill_rates else "",
            "Quoted as per BOQ spec" if prefill_rates else "",
        ]
        for c_idx, val in enumerate(vals, start=1):
            cell = ws.cell(row=r, column=c_idx, value=val)
            cell.border = thin_border
            cell.alignment = Alignment(vertical="center", wrap_text=(c_idx in (3, 4, 10)))
            if c_idx in (7, 9, 10):
                cell.fill = input_fill
            if c_idx in (7, 8):
                cell.number_format = "#,##0"
        ws.row_dimensions[r].height = 24

    end_data_row = start_data_row + max(len(items) - 1, 0)
    total_row = end_data_row + 1
    ws.cell(row=total_row, column=7, value="GRAND TOTAL").font = val_font
    tot_cell = ws.cell(row=total_row, column=8, value=f"=SUM(H{start_data_row}:H{end_data_row})")
    tot_cell.font = val_font
    tot_cell.number_format = "#,##0"
    ws.row_dimensions[total_row].height = 26

    widths = [14, 12, 36, 40, 11, 10, 16, 18, 16, 28]
    for idx, w in enumerate(widths, start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(idx)].width = w

    meta_ws = wb.create_sheet("_RFQ_META")
    meta_ws.sheet_state = "hidden"
    meta_ws.append(["rfq_code", rfq["rfq_code"]])
    meta_ws.append(["rfq_id", rfq["id"]])
    meta_ws.append(["project_id", project["id"]])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def parse_filled_rfq_excel(file_bytes: bytes) -> Dict[str, Any]:
    """Auto-capture RFQ code and vendor line rates from a returned RFQ Excel file."""
    wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)

    rfq_code = ""
    if "_RFQ_META" in wb.sheetnames:
        meta_ws = wb["_RFQ_META"]
        for row in meta_ws.iter_rows(values_only=True):
            if row and str(row[0] or "").strip().lower() == "rfq_code" and len(row) > 1:
                rfq_code = str(row[1] or "").strip()
                break

    ws = wb["RFQ_Quote_Sheet"] if "RFQ_Quote_Sheet" in wb.sheetnames else wb.active

    if not rfq_code:
        rfq_pattern = re.compile(r"\bRFQ-\d{4}-\d+\b", re.IGNORECASE)
        for row in ws.iter_rows(min_row=1, max_row=8, values_only=True):
            for val in row:
                if val is not None:
                    m = rfq_pattern.search(str(val))
                    if m:
                        rfq_code = m.group(0).upper()
                        break
            if rfq_code:
                break

    if not rfq_code:
        raise ValueError("Could not auto-detect an RFQ Code (e.g., RFQ-2026-104) inside the uploaded Excel file.")

    header_row_idx = 6
    col_map: Dict[str, int] = {}
    for r_idx in range(1, min(ws.max_row + 1, 15)):
        row_vals = [str(c or "").strip().lower() for c in next(ws.iter_rows(min_row=r_idx, max_row=r_idx, values_only=True))]
        has_rate_col = any(v == "rate" or ("unit rate" in v and len(v) < 30) for v in row_vals)
        has_item_col = any("ref id" in v or "item description" in v or v == "quantity" for v in row_vals)
        if has_rate_col and has_item_col:
            header_row_idx = r_idx
            for c_i, h in enumerate(row_vals):
                if "ref id" in h:
                    col_map["boq_item_id"] = c_i
                elif "item code" in h:
                    col_map["item_code"] = c_i
                elif "description" in h:
                    col_map["description"] = c_i
                elif "unit rate" in h or h == "rate":
                    col_map["unit_rate"] = c_i
                elif "lead" in h:
                    col_map["lead_time_days"] = c_i
                elif "remark" in h:
                    col_map["remarks"] = c_i
            break

    captured_items: List[Dict[str, Any]] = []
    for row in ws.iter_rows(min_row=header_row_idx + 1, values_only=True):
        if not row or all(v is None or str(v).strip() == "" for v in row):
            continue
        row_str = " ".join(str(v or "") for v in row).lower()
        if "grand total" in row_str:
            break

        def val(key: str, default_idx: int) -> Any:
            idx = col_map.get(key, default_idx)
            return row[idx] if idx < len(row) else None

        raw_rate = val("unit_rate", 6)
        if raw_rate is None or str(raw_rate).strip() == "":
            continue
        cleaned_rate = re.sub(r"(?i)(?:inr|rs\.?|[₹$,\s])", "", str(raw_rate)).strip()
        try:
            unit_rate = float(cleaned_rate)
            if unit_rate < 0:
                continue
        except ValueError:
            continue

        raw_lead = val("lead_time_days", 8)
        try:
            lead_days = int(float(str(raw_lead).strip())) if raw_lead not in (None, "") else 14
        except ValueError:
            lead_days = 14

        captured_items.append(
            {
                "boq_item_id": str(val("boq_item_id", 0) or "").strip(),
                "item_code": str(val("item_code", 1) or "").strip(),
                "description": str(val("description", 2) or "").strip(),
                "unit_rate": unit_rate,
                "lead_time_days": lead_days,
                "remarks": str(val("remarks", 9) or "").strip(),
            }
        )

    if not captured_items:
        raise ValueError(f"Detected {rfq_code}, but no filled Unit Rate values were found in the Excel rows.")

    return {"rfq_code": rfq_code, "items": captured_items}


def generate_po_excel(po: Dict[str, Any], org: Dict[str, Any], project: Dict[str, Any]) -> bytes:
    """Generate a formatted official Purchase Order Excel workbook for studio & vendor."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Purchase_Order"

    dark_fill = PatternFill(start_color="141413", end_color="141413", fill_type="solid")
    oat_fill = PatternFill(start_color="F5F4ED", end_color="F5F4ED", fill_type="solid")
    green_fill = PatternFill(start_color="EEF7F2", end_color="EEF7F2", fill_type="solid")
    title_font = Font(name="Calibri", size=14, bold=True, color="FAF9F5")
    label_font = Font(name="Calibri", size=10, bold=True, color="5E5D59")
    val_font = Font(name="Calibri", size=11, bold=True, color="141413")
    header_font = Font(name="Calibri", size=10, bold=True, color="FAF9F5")
    thin_border = Border(
        left=Side(style="thin", color="DEDCD1"),
        right=Side(style="thin", color="DEDCD1"),
        top=Side(style="thin", color="DEDCD1"),
        bottom=Side(style="thin", color="DEDCD1"),
    )

    ws.merge_cells("A1:I1")
    ws["A1"] = f"OFFICIAL PURCHASE ORDER · {po['po_number']}"
    ws["A1"].fill = dark_fill
    ws["A1"].font = title_font
    ws["A1"].alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 32

    meta_rows = [
        ("Issued By", org.get("name", "Atelier Studio"), "PO Number", po["po_number"]),
        ("Project & Site", f"{project.get('name', '')} · {project.get('location', '')}", "RFQ Reference", po["rfq_code"]),
        ("Awarded Vendor", f"{po['vendor_name']} ({po.get('vendor_company') or ''})", "Issued Date", po["issued_at"][:10]),
        ("Vendor Email", po.get('vendor_email', ''), "PO Status", "Vendor Acknowledged" if po.get("status") == "acknowledged" else "Issued to Vendor"),
    ]
    for r_idx, (l1, v1, l2, v2) in enumerate(meta_rows, start=2):
        ws.cell(row=r_idx, column=1, value=l1).font = label_font
        ws.cell(row=r_idx, column=1).fill = oat_fill
        c1 = ws.cell(row=r_idx, column=2, value=v1)
        c1.font = val_font
        ws.merge_cells(start_row=r_idx, start_column=2, end_row=r_idx, end_column=5)

        ws.cell(row=r_idx, column=6, value=l2).font = label_font
        ws.cell(row=r_idx, column=6).fill = oat_fill
        c2 = ws.cell(row=r_idx, column=7, value=v2)
        c2.font = val_font
        ws.merge_cells(start_row=r_idx, start_column=7, end_row=r_idx, end_column=9)
        ws.row_dimensions[r_idx].height = 22

    headers = [
        "#",
        "Item Code",
        "Item Description",
        "Specification",
        "Qty",
        "Unit",
        "Awarded Rate (INR)",
        "Lead Time (Days)",
        "Line Total (INR)",
    ]
    header_row = 7
    ws.row_dimensions[header_row].height = 26
    for col_idx, h in enumerate(headers, start=1):
        cell = ws.cell(row=header_row, column=col_idx, value=h)
        cell.fill = dark_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")

    items = po.get("items") or []
    start_row = 8
    for idx, item in enumerate(items, start=1):
        r = start_row + idx - 1
        vals = [
            idx,
            item["item_code"],
            item["description"],
            item.get("specification", ""),
            float(item["quantity"]),
            item["unit"],
            float(item["unit_rate"]),
            int(item.get("lead_time_days") or 14),
            f"=E{r}*G{r}",
        ]
        for c_idx, v in enumerate(vals, start=1):
            c = ws.cell(row=r, column=c_idx, value=v)
            c.border = thin_border
            c.alignment = Alignment(vertical="center", wrap_text=(c_idx in (3, 4)))
            if c_idx in (7, 9):
                c.number_format = "#,##0"
        ws.row_dimensions[r].height = 24

    end_row = start_row + max(len(items) - 1, 0)
    sub_row = end_row + 1
    gst_row = end_row + 2
    tot_row = end_row + 3

    ws.cell(row=sub_row, column=8, value="Subtotal").font = label_font
    c_sub = ws.cell(row=sub_row, column=9, value=float(po.get("subtotal") or 0))
    c_sub.font = val_font
    c_sub.number_format = "#,##0"

    ws.cell(row=gst_row, column=8, value=f"GST ({po.get('gst_percent', 18.0):g}%)").font = label_font
    c_gst = ws.cell(row=gst_row, column=9, value=float(po.get("gst_amount") or 0))
    c_gst.font = val_font
    c_gst.number_format = "#,##0"

    c_tot_lbl = ws.cell(row=tot_row, column=8, value="GRAND TOTAL (INR)")
    c_tot_lbl.font = val_font
    c_tot_lbl.fill = green_fill
    c_tot = ws.cell(row=tot_row, column=9, value=float(po.get("total_amount") or 0))
    c_tot.font = Font(name="Calibri", size=12, bold=True, color="1B6B46")
    c_tot.fill = green_fill
    c_tot.number_format = "#,##0"
    ws.row_dimensions[tot_row].height = 26

    widths = [6, 12, 34, 38, 10, 10, 18, 16, 20]
    for idx, w in enumerate(widths, start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(idx)].width = w

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
