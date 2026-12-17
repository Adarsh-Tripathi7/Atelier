import base64
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from auth import create_token, hash_password, verify_password, verify_token
from billing import get_plan, list_plans
from boq_engine import (
    generate_excel_template,
    generate_rfq_excel,
    normalize_key,
    parse_excel_boq,
    parse_filled_rfq_excel,
    validate_rows,
)
from db import (
    decode_user_dict,
    default_permissions_for_role,
    get_conn,
    init_db,
    is_postgres,
    row_to_dict,
    rows_to_dicts,
)
from integrations import (
    create_payment_checkout,
    gemini_extract_boq,
    send_password_reset_email,
    send_rfq_email,
    send_rfq_whatsapp,
    verify_google_id_token,
)

app = FastAPI(title="Atelier RFQ SaaS API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup_event() -> None:
    init_db()


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def future_iso(days: int = 30) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _require_active_access(conn: Any, org_id: str) -> Dict[str, Any]:
    row = conn.execute("SELECT * FROM organizations WHERE id = ?", (org_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = row_to_dict(row)
    if not int(org.get("access_granted", 0)):
        conn.close()
        raise HTTPException(
            status_code=402,
            detail="Workspace access requires an active paid subscription. Complete payment or contact your administrator.",
        )
    return org


def _log_audit(conn: Any, org_id: str, actor_name: str, action: str, details: str) -> None:
    conn.execute(
        "INSERT INTO audit_logs (id, org_id, actor_name, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (f"aud-{uuid.uuid4().hex[:8]}", org_id, actor_name, action, details, now_iso()),
    )


# --- Pydantic Schemas ---

class SignupPayload(BaseModel):
    org_name: str
    admin_name: str
    email: str
    password: str
    plan_id: str = "multi_studio"
    portal_mode: str = "multi_client"


class LoginPayload(BaseModel):
    email: str
    password: str


class ForgotPasswordPayload(BaseModel):
    email: str


class ResetPasswordPayload(BaseModel):
    email: str
    reset_token: str
    code: str
    new_password: str


class GoogleAuthPayload(BaseModel):
    id_token: str = ""
    email: str = ""
    name: str = ""
    org_name: str = ""
    plan_id: str = "multi_studio"
    portal_mode: str = "multi_client"


class SubscriptionUpdate(BaseModel):
    plan_id: str
    portal_mode: str
    brand_color: str = "#ff385c"
    custom_domain: str = ""


class CheckoutCreatePayload(BaseModel):
    org_id: str
    plan_id: str
    currency: str = "INR"
    provider: str = "razorpay"  # razorpay | stripe | upi_manual
    success_url: str = ""


class PaymentVerifyPayload(BaseModel):
    payment_id: str
    transaction_ref: str = ""
    mode: str = "instant_gateway"  # instant_gateway | utr_review


class FounderAccessUpdate(BaseModel):
    grant: bool
    plan_id: Optional[str] = None
    payment_reference: str = ""
    note: str = ""


class FounderProvisionPayload(BaseModel):
    org_name: str
    admin_name: str
    email: str
    password: str = "atelier2026"
    plan_id: str = "multi_studio"
    portal_mode: str = "multi_client"
    grant_immediately: bool = True
    payment_reference: str = ""


class ClientPortalCreate(BaseModel):
    project_id: str
    client_name: str
    show_vendor_names: bool = True
    show_unit_rates: bool = True
    allow_client_approval: bool = True


class ClientApprovalPayload(BaseModel):
    token: str
    note: str = ""


class DispatchRequest(BaseModel):
    vendor_id: str
    channel: str  # Email | WhatsApp


class InboundWebhookPayload(BaseModel):
    sender_email: str = ""
    sender_phone: str = ""
    filename: str = "quote.xlsx"
    file_base64: str
    channel: str = "Email"


class UserCreate(BaseModel):
    name: str
    email: str
    role: str
    specialty: str = ""
    company: str = "Atelier Meridian"
    phone: str = ""
    password: str = ""
    permissions: Optional[List[str]] = None
    org_id: str = "org-meridian"


class UserPasswordUpdate(BaseModel):
    password: str


class UserPermissionsUpdate(BaseModel):
    permissions: List[str]


class ProjectCreate(BaseModel):
    name: str
    client: str
    location: str
    area_sqft: int = 2500
    boq_route: str = "excel"
    created_by: str = "u-admin-1"
    org_id: str = "org-meridian"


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
    channel: str
    notes: str = ""
    gst_percent: float = 18.0
    freight_amount: float = 0.0
    items: List[QuoteItemInput]


class SelectionItem(BaseModel):
    package_id: str
    boq_item_id: Optional[str] = None
    vendor_id: str
    quote_id: str
    awarded_amount: float


class SelectionCreate(BaseModel):
    rfq_id: str
    mode: str
    awards: List[SelectionItem]


class PoAckPayload(BaseModel):
    vendor_id: str
    note: str = ""


def _create_notification(
    conn: Any,
    org_id: str,
    recipient_user_id: str,
    recipient_role: str,
    category: str,
    title: str,
    message: str,
    target_tab: str = "",
    link_ref: str = "",
) -> str:
    nid = f"ntf-{uuid.uuid4().hex[:8]}"
    conn.execute(
        """INSERT INTO notifications
        (id, org_id, recipient_user_id, recipient_role, category, title, message, target_tab, link_ref, is_read, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)""",
        (nid, org_id, recipient_user_id, recipient_role, category, title, message, target_tab, link_ref, now_iso()),
    )
    return nid


def _attach_po_items(conn: Any, pos: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    for po in pos:
        po["items"] = rows_to_dicts(
            conn.execute("SELECT * FROM purchase_order_items WHERE po_id = ? ORDER BY id ASC", (po["id"],)).fetchall()
        )
    return pos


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
    purchase_orders = _attach_po_items(
        conn,
        rows_to_dicts(
            conn.execute(
                """SELECT po.*, pr.name as project_name, pr.location as project_location
                   FROM purchase_orders po
                   JOIN projects pr ON po.project_id = pr.id
                   WHERE po.project_id = ? ORDER BY po.issued_at DESC""",
                (project_id,),
            ).fetchall()
        ),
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
        "purchase_orders": purchase_orders,
    }


def _bootstrap_for_org(org_id: Optional[str] = None, project_id: Optional[str] = None) -> Dict[str, Any]:
    conn = get_conn()
    orgs = rows_to_dicts(conn.execute("SELECT * FROM organizations ORDER BY created_at ASC").fetchall())
    active_org = next((o for o in orgs if o["id"] == org_id), orgs[0] if orgs else None)
    oid = active_org["id"] if active_org else "org-meridian"

    users = [
        decode_user_dict(u)
        for u in rows_to_dicts(
            conn.execute(
                "SELECT id, org_id, name, email, role, specialty, company, phone, avatar_initials, permissions_json, created_at FROM users WHERE org_id = ? ORDER BY created_at ASC",
                (oid,),
            ).fetchall()
        )
    ]
    projects = rows_to_dicts(
        conn.execute("SELECT * FROM projects WHERE org_id = ? ORDER BY created_at ASC", (oid,)).fetchall()
    )
    history = rows_to_dicts(
        conn.execute("SELECT * FROM price_history WHERE org_id = ? ORDER BY recorded_at DESC", (oid,)).fetchall()
    )
    client_portals = rows_to_dicts(
        conn.execute(
            """SELECT cp.*, p.name as project_name
               FROM client_portals cp JOIN projects p ON cp.project_id = p.id
               WHERE cp.org_id = ? ORDER BY cp.created_at DESC""",
            (oid,),
        ).fetchall()
    )
    audit_logs = rows_to_dicts(
        conn.execute("SELECT * FROM audit_logs WHERE org_id = ? ORDER BY created_at DESC LIMIT 20", (oid,)).fetchall()
    )
    payments = rows_to_dicts(
        conn.execute("SELECT * FROM payments WHERE org_id = ? ORDER BY created_at DESC", (oid,)).fetchall()
    )
    conn.close()

    active_pid = project_id if any(p["id"] == project_id for p in projects) else (projects[0]["id"] if projects else None)
    active_bundle = _build_project_bundle(active_pid) if active_pid else None
    plan = get_plan(active_org["plan_id"]) if active_org else get_plan("multi_studio")

    return {
        "organizations": orgs,
        "active_organization": active_org,
        "active_plan": plan,
        "plans": list_plans(),
        "client_portals": client_portals,
        "audit_logs": audit_logs,
        "payments": payments,
        "users": users,
        "projects": projects,
        "active_project": active_bundle,
        "price_history": history,
    }


# --- Core Endpoints ---

@app.get("/")
@app.head("/")
def root_status() -> Dict[str, str]:
    return {"status": "ok", "service": "Atelier RFQ API", "health": "/api/health"}


@app.get("/api/health")
def health() -> Dict[str, str]:
    db_kind = "PostgreSQL" if is_postgres() else "SQLite"
    return {
        "status": "ok",
        "database": db_kind.lower(),
        "engine": f"Python FastAPI + {db_kind} + Multi-Tenant SaaS + openpyxl",
    }


@app.get("/api/plans")
def plans() -> List[Dict[str, Any]]:
    return list_plans()


@app.get("/api/bootstrap")
def bootstrap(org_id: Optional[str] = None, project_id: Optional[str] = None) -> Dict[str, Any]:
    return _bootstrap_for_org(org_id=org_id, project_id=project_id)


@app.post("/api/auth/signup")
def signup(payload: SignupPayload) -> Dict[str, Any]:
    org_name = payload.org_name.strip()
    admin_name = payload.admin_name.strip()
    email = payload.email.strip().lower()
    if not org_name or not admin_name or not email:
        raise HTTPException(status_code=400, detail="Organization name, admin name, and email are required.")
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")

    conn = get_conn()
    if conn.execute("SELECT 1 FROM users WHERE LOWER(email) = LOWER(?)", (email,)).fetchone():
        conn.close()
        raise HTTPException(status_code=409, detail="An account with this email already exists. Please sign in.")

    oid = f"org-{uuid.uuid4().hex[:8]}"
    slug_base = "".join(c if c.isalnum() else "-" for c in org_name.lower()).strip("-") or "studio"
    slug = f"{slug_base}-{uuid.uuid4().hex[:4]}"
    created = now_iso()

    plan = get_plan(payload.plan_id)
    portal_mode = "single_client" if payload.plan_id == "single_starter" else payload.portal_mode

    conn.execute(
        """INSERT INTO organizations
        (id, name, slug, portal_mode, brand_color, custom_domain, plan_id, subscription_status, access_granted, current_period_end, last_payment_ref, ai_boq_used, billing_provider, created_at)
        VALUES (?, ?, ?, ?, '#ff385c', '', ?, 'pending_payment', 0, '', '', 0, 'razorpay', ?)""",
        (oid, org_name, slug, portal_mode, plan["id"], created),
    )

    uid = f"u-{uuid.uuid4().hex[:8]}"
    initials = "".join(p[0].upper() for p in admin_name.split() if p)[:2] or "AD"
    admin_perms = default_permissions_for_role("Admin")
    conn.execute(
        "INSERT INTO users (id, org_id, name, email, password_hash, role, specialty, company, phone, avatar_initials, permissions_json, created_at) VALUES (?, ?, ?, ?, ?, 'Admin', 'Workspace Owner', ?, '', ?, ?, ?)",
        (uid, oid, admin_name, email, hash_password(payload.password), org_name, initials, json.dumps(admin_perms), created),
    )

    # Create a starter project automatically
    pid = f"proj-{uuid.uuid4().hex[:8]}"
    conn.execute(
        "INSERT INTO projects (id, org_id, name, client, location, area_sqft, boq_route, status, created_by, created_at) VALUES (?, ?, ?, ?, 'India', 3200, 'excel', 'BOQ Intake', ?, ?)",
        (pid, oid, f"{org_name} — Flagship Project", org_name, uid, created),
    )
    _log_audit(conn, oid, admin_name, "workspace_signup", f"Subscribed to {plan['name']} ({portal_mode}).")
    conn.commit()
    conn.close()

    token = create_token({"user_id": uid, "org_id": oid, "role": "Admin", "email": email})
    user_obj = {"id": uid, "org_id": oid, "name": admin_name, "email": email, "role": "Admin", "specialty": "Workspace Owner", "company": org_name, "avatar_initials": initials, "permissions": admin_perms, "created_at": created}
    return {"token": token, "user": user_obj, "bootstrap": _bootstrap_for_org(org_id=oid, project_id=pid)}


@app.post("/api/auth/login")
def login(payload: LoginPayload) -> Dict[str, Any]:
    conn = get_conn()
    user = conn.execute(
        "SELECT * FROM users WHERE LOWER(email) = LOWER(?) ORDER BY created_at ASC LIMIT 1",
        (payload.email.strip(),),
    ).fetchone()
    conn.close()
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    u = row_to_dict(user)
    if not u.get("password_hash") or not verify_password(payload.password, u["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token = create_token({"user_id": u["id"], "org_id": u["org_id"], "role": u["role"], "email": u["email"]})
    return {"token": token, "user": decode_user_dict(u), "bootstrap": _bootstrap_for_org(org_id=u["org_id"])}


@app.post("/api/auth/forgot-password")
def forgot_password(payload: ForgotPasswordPayload) -> Dict[str, Any]:
    conn = get_conn()
    user = conn.execute("SELECT * FROM users WHERE LOWER(email) = LOWER(?)", (payload.email.strip(),)).fetchone()
    conn.close()
    if not user:
        raise HTTPException(status_code=404, detail="No account found with that email address.")
    u = row_to_dict(user)
    import secrets
    code = f"{secrets.randbelow(900000) + 100000}"
    reset_token = create_token({"purpose": "password_reset", "user_id": u["id"], "email": u["email"], "code": code}, ttl_seconds=900)
    delivery = send_password_reset_email(u["email"], u["name"], code)
    resp: Dict[str, Any] = {"sent": True, "mode": delivery["mode"], "reset_token": reset_token}
    if not delivery.get("delivered"):
        resp["preview_code"] = code
    return resp


@app.post("/api/auth/reset-password")
def reset_password(payload: ResetPasswordPayload) -> Dict[str, Any]:
    data = verify_token(payload.reset_token)
    if not data or data.get("purpose") != "password_reset":
        raise HTTPException(status_code=400, detail="Reset token expired or invalid.")
    if data.get("email", "").lower() != payload.email.strip().lower() or data.get("code") != payload.code.strip():
        raise HTTPException(status_code=400, detail="Invalid 6-digit verification code.")
    if len(payload.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")

    conn = get_conn()
    new_hash = hash_password(payload.new_password)
    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_hash, data["user_id"]))
    user = row_to_dict(conn.execute("SELECT * FROM users WHERE id = ?", (data["user_id"],)).fetchone())
    _log_audit(conn, user["org_id"], user["name"], "password_reset", "Password updated via verification code.")
    conn.commit()
    conn.close()

    token = create_token({"user_id": user["id"], "org_id": user["org_id"], "role": user["role"], "email": user["email"]})
    return {"token": token, "user": decode_user_dict(user), "bootstrap": _bootstrap_for_org(org_id=user["org_id"])}


@app.post("/api/auth/google")
def google_auth(payload: GoogleAuthPayload) -> Dict[str, Any]:
    if payload.id_token.strip():
        try:
            info = verify_google_id_token(payload.id_token.strip())
            email = info["email"].strip().lower()
            name = info["name"].strip()
        except Exception as exc:
            raise HTTPException(status_code=401, detail=f"Google verification failed: {exc}")
    elif payload.email.strip():
        email = payload.email.strip().lower()
        name = (payload.name or email.split("@")[0]).strip()
    else:
        raise HTTPException(status_code=400, detail="Provide Google id_token or email.")

    conn = get_conn()
    existing = conn.execute("SELECT * FROM users WHERE LOWER(email) = LOWER(?)", (email,)).fetchone()
    if existing:
        u = row_to_dict(existing)
        conn.close()
        token = create_token({"user_id": u["id"], "org_id": u["org_id"], "role": u["role"], "email": u["email"]})
        return {"token": token, "user": decode_user_dict(u), "bootstrap": _bootstrap_for_org(org_id=u["org_id"])}

    conn.close()
    # Auto-provision a new subscriber workspace for first-time Google sign-in
    return signup(
        SignupPayload(
            org_name=payload.org_name or f"{name.split()[0]}'s Interior Studio",
            admin_name=name,
            email=email,
            password=uuid.uuid4().hex,
            plan_id=payload.plan_id,
            portal_mode=payload.portal_mode,
        )
    )


@app.put("/api/orgs/{org_id}/subscription")
def update_subscription(org_id: str, payload: SubscriptionUpdate) -> Dict[str, Any]:
    plan = get_plan(payload.plan_id)
    effective_mode = "single_client" if not plan["limits"]["multi_client_portal"] else payload.portal_mode
    conn = get_conn()
    org_row = conn.execute("SELECT * FROM organizations WHERE id = ?", (org_id,)).fetchone()
    if not org_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = row_to_dict(org_row)
    next_status = "active" if int(org.get("access_granted", 0)) == 1 else org["subscription_status"]
    conn.execute(
        "UPDATE organizations SET plan_id = ?, portal_mode = ?, brand_color = ?, custom_domain = ?, subscription_status = ? WHERE id = ?",
        (plan["id"], effective_mode, payload.brand_color, payload.custom_domain.strip(), next_status, org_id),
    )
    _log_audit(conn, org_id, "Admin", "subscription_updated", f"Selected {plan['name']} · portal_mode={effective_mode}.")
    conn.commit()
    conn.close()
    return _bootstrap_for_org(org_id=org_id)


@app.post("/api/billing/checkout")
def billing_checkout(payload: CheckoutCreatePayload) -> Dict[str, Any]:
    plan = get_plan(payload.plan_id)
    conn = get_conn()
    org_row = conn.execute("SELECT * FROM organizations WHERE id = ?", (payload.org_id,)).fetchone()
    if not org_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = row_to_dict(org_row)
    admin_row = conn.execute("SELECT email FROM users WHERE org_id = ? AND role = 'Admin' LIMIT 1", (payload.org_id,)).fetchone()
    admin_email = admin_row["email"] if admin_row else "billing@ateliermeridian.in"

    pay_id = f"pay-{uuid.uuid4().hex[:8]}"
    created = now_iso()
    gw = create_payment_checkout(
        org_name=org["name"],
        admin_email=admin_email,
        plan=plan,
        currency=payload.currency,
        provider=payload.provider,
        payment_id=pay_id,
        success_url=payload.success_url,
    )
    conn.execute(
        """INSERT INTO payments
        (id, org_id, plan_id, amount_inr, amount_usd, currency, provider, status, payment_reference, checkout_url, notes, paid_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, '', ?)""",
        (
            pay_id,
            payload.org_id,
            plan["id"],
            int(plan["price_monthly_inr"]),
            int(plan["price_monthly_usd"]),
            payload.currency.upper(),
            payload.provider,
            gw.get("gateway_ref", ""),
            gw.get("checkout_url", ""),
            f"Checkout initiated for {plan['name']}",
            created,
        ),
    )
    conn.commit()
    payment = row_to_dict(conn.execute("SELECT * FROM payments WHERE id = ?", (pay_id,)).fetchone())
    conn.close()
    return {
        "payment": payment,
        "checkout_url": gw.get("checkout_url", ""),
        "upi_id": gw.get("upi_id", ""),
        "upi_uri": gw.get("upi_uri", ""),
        "mode": gw.get("mode", "gateway_test_or_upi"),
    }


@app.post("/api/billing/verify-payment")
def verify_payment(payload: PaymentVerifyPayload) -> Dict[str, Any]:
    conn = get_conn()
    pay_row = conn.execute("SELECT * FROM payments WHERE id = ?", (payload.payment_id,)).fetchone()
    if not pay_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Payment record not found.")
    pay = row_to_dict(pay_row)
    org_id = pay["org_id"]
    plan = get_plan(pay["plan_id"])
    effective_mode = "single_client" if not plan["limits"]["multi_client_portal"] else "multi_client"
    ref = payload.transaction_ref.strip() or pay["payment_reference"] or f"TXN-{uuid.uuid4().hex[:8].upper()}"

    if payload.mode == "utr_review":
        if not payload.transaction_ref.strip():
            conn.close()
            raise HTTPException(status_code=400, detail="Enter your UPI UTR or bank transaction reference number.")
        conn.execute(
            "UPDATE payments SET status = 'pending_approval', payment_reference = ?, notes = 'UPI/Bank reference submitted for verification' WHERE id = ?",
            (ref, pay["id"]),
        )
        _log_audit(conn, org_id, "Billing", "utr_submitted", f"Submitted payment reference {ref} for {plan['name']}.")
        conn.commit()
        updated_pay = row_to_dict(conn.execute("SELECT * FROM payments WHERE id = ?", (pay["id"],)).fetchone())
        conn.close()
        return {"payment": updated_pay, "bootstrap": _bootstrap_for_org(org_id=org_id)}

    paid_at = now_iso()
    period_end = future_iso(30)
    conn.execute(
        "UPDATE payments SET status = 'paid', payment_reference = ?, paid_at = ?, notes = ? WHERE id = ?",
        (ref, paid_at, f"Payment verified ({pay['provider']})", pay["id"]),
    )
    conn.execute(
        """UPDATE organizations
        SET plan_id = ?, portal_mode = ?, subscription_status = 'active', access_granted = 1,
            current_period_end = ?, last_payment_ref = ?, billing_provider = ?
        WHERE id = ?""",
        (plan["id"], effective_mode, period_end, ref, pay["provider"], org_id),
    )
    _log_audit(conn, org_id, "Billing", "payment_verified", f"Activated {plan['name']} via {pay['provider']} (Ref: {ref}).")
    conn.commit()
    updated_pay = row_to_dict(conn.execute("SELECT * FROM payments WHERE id = ?", (pay["id"],)).fetchone())
    conn.close()
    return {"payment": updated_pay, "bootstrap": _bootstrap_for_org(org_id=org_id)}


@app.post("/api/webhooks/stripe")
@app.post("/api/webhooks/razorpay")
def payment_gateway_webhook(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Receives Stripe Checkout / Razorpay Payment Link paid callbacks and grants org access."""
    payment_id = (
        payload.get("client_reference_id")
        or payload.get("reference_id")
        or (payload.get("data", {}).get("object", {}) if isinstance(payload.get("data"), dict) else {}).get("client_reference_id")
        or payload.get("payment_id")
        or ""
    )
    if not payment_id:
        raise HTTPException(status_code=400, detail="Missing payment reference id in webhook payload.")
    ref = str(payload.get("id") or payload.get("payment_ref") or f"WH-{uuid.uuid4().hex[:6].upper()}")
    res = verify_payment(PaymentVerifyPayload(payment_id=str(payment_id), transaction_ref=ref, mode="instant_gateway"))
    return {"ok": True, "payment": res["payment"]}


@app.get("/api/founder/overview")
def founder_overview() -> Dict[str, Any]:
    conn = get_conn()
    orgs = rows_to_dicts(conn.execute("SELECT * FROM organizations ORDER BY created_at DESC").fetchall())
    for o in orgs:
        o["project_count"] = conn.execute("SELECT COUNT(*) FROM projects WHERE org_id = ?", (o["id"],)).fetchone()[0]
        o["user_count"] = conn.execute("SELECT COUNT(*) FROM users WHERE org_id = ? AND role != 'Vendor'", (o["id"],)).fetchone()[0]
        admin_u = conn.execute("SELECT name, email FROM users WHERE org_id = ? AND role = 'Admin' LIMIT 1", (o["id"],)).fetchone()
        o["admin_email"] = admin_u["email"] if admin_u else ""
        o["admin_name"] = admin_u["name"] if admin_u else ""
    payments = rows_to_dicts(
        conn.execute(
            """SELECT p.*, o.name as org_name
               FROM payments p JOIN organizations o ON p.org_id = o.id
               ORDER BY p.created_at DESC"""
        ).fetchall()
    )
    conn.close()
    return {"organizations": orgs, "payments": payments}


@app.post("/api/founder/orgs/{org_id}/access")
def founder_update_org_access(org_id: str, payload: FounderAccessUpdate) -> Dict[str, Any]:
    conn = get_conn()
    org_row = conn.execute("SELECT * FROM organizations WHERE id = ?", (org_id,)).fetchone()
    if not org_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Organization not found.")
    org = row_to_dict(org_row)
    plan = get_plan(payload.plan_id or org["plan_id"])
    effective_mode = "single_client" if not plan["limits"]["multi_client_portal"] else org["portal_mode"]

    if payload.grant:
        ref = payload.payment_reference.strip() or f"FOUNDER-{uuid.uuid4().hex[:6].upper()}"
        paid_at = now_iso()
        period_end = future_iso(30)
        pending_pay = conn.execute(
            "SELECT id FROM payments WHERE org_id = ? AND status IN ('pending', 'pending_approval') ORDER BY created_at DESC LIMIT 1",
            (org_id,),
        ).fetchone()
        if pending_pay:
            conn.execute(
                "UPDATE payments SET status = 'paid', payment_reference = ?, paid_at = ?, notes = ? WHERE id = ?",
                (ref, paid_at, payload.note.strip() or "Approved & activated by Founder", pending_pay["id"]),
            )
        else:
            conn.execute(
                """INSERT INTO payments
                (id, org_id, plan_id, amount_inr, amount_usd, currency, provider, status, payment_reference, checkout_url, notes, paid_at, created_at)
                VALUES (?, ?, ?, ?, ?, 'INR', 'upi_manual', 'paid', ?, '', ?, ?, ?)""",
                (
                    f"pay-{uuid.uuid4().hex[:8]}",
                    org_id,
                    plan["id"],
                    int(plan["price_monthly_inr"]),
                    int(plan["price_monthly_usd"]),
                    ref,
                    payload.note.strip() or "Manual access granted upon payment",
                    paid_at,
                    paid_at,
                ),
            )
        conn.execute(
            """UPDATE organizations
            SET plan_id = ?, portal_mode = ?, subscription_status = 'active', access_granted = 1,
                current_period_end = ?, last_payment_ref = ?
            WHERE id = ?""",
            (plan["id"], effective_mode, period_end, ref, org_id),
        )
        _log_audit(conn, org_id, "Platform Owner", "access_granted", f"Granted paid access for {plan['name']} (Ref: {ref}).")
    else:
        conn.execute(
            "UPDATE organizations SET subscription_status = 'suspended', access_granted = 0 WHERE id = ?",
            (org_id,),
        )
        _log_audit(conn, org_id, "Platform Owner", "access_revoked", payload.note.strip() or "Workspace access suspended.")

    conn.commit()
    conn.close()
    return founder_overview()


@app.post("/api/founder/provision-client")
def founder_provision_client(payload: FounderProvisionPayload) -> Dict[str, Any]:
    res = signup(
        SignupPayload(
            org_name=payload.org_name,
            admin_name=payload.admin_name,
            email=payload.email,
            password=payload.password,
            plan_id=payload.plan_id,
            portal_mode=payload.portal_mode,
        )
    )
    oid = res["bootstrap"]["active_organization"]["id"]
    if payload.grant_immediately:
        founder_update_org_access(
            oid,
            FounderAccessUpdate(
                grant=True,
                plan_id=payload.plan_id,
                payment_reference=payload.payment_reference or f"INV-{uuid.uuid4().hex[:6].upper()}",
                note="Provisioned with active paid access by Founder",
            ),
        )
    return founder_overview()


@app.post("/api/orgs/{org_id}/client-portals")
def create_client_portal(org_id: str, payload: ClientPortalCreate) -> Dict[str, Any]:
    conn = get_conn()
    _require_active_access(conn, org_id)
    if not conn.execute("SELECT 1 FROM projects WHERE id = ? AND org_id = ?", (payload.project_id, org_id)).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found in this organization.")
    cp_id = f"cp-{uuid.uuid4().hex[:8]}"
    slug_base = "".join(c if c.isalnum() else "-" for c in payload.client_name.lower()).strip("-") or "client"
    slug = f"{slug_base}-{uuid.uuid4().hex[:4]}"
    token = f"cp_tok_{uuid.uuid4().hex[:12]}"
    conn.execute(
        """INSERT INTO client_portals
        (id, org_id, project_id, client_name, portal_slug, access_token, show_vendor_names, show_unit_rates, allow_client_approval, client_approved_at, client_approval_note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?)""",
        (
            cp_id,
            org_id,
            payload.project_id,
            payload.client_name.strip(),
            slug,
            token,
            1 if payload.show_vendor_names else 0,
            1 if payload.show_unit_rates else 0,
            1 if payload.allow_client_approval else 0,
            now_iso(),
        ),
    )
    _log_audit(conn, org_id, "Admin", "client_portal_created", f"Created Single-Client Portal '{slug}' for {payload.client_name}.")
    conn.commit()
    conn.close()
    return _bootstrap_for_org(org_id=org_id, project_id=payload.project_id)


@app.get("/api/client-portal/{slug}")
def get_client_portal(slug: str, token: str = "") -> Dict[str, Any]:
    conn = get_conn()
    cp = conn.execute("SELECT * FROM client_portals WHERE portal_slug = ?", (slug,)).fetchone()
    if not cp:
        conn.close()
        raise HTTPException(status_code=404, detail="Client portal not found.")
    cp_dict = row_to_dict(cp)
    if not token or cp_dict["access_token"] != token:
        conn.close()
        raise HTTPException(status_code=403, detail="Invalid or missing client portal access token.")
    org = row_to_dict(conn.execute("SELECT * FROM organizations WHERE id = ?", (cp_dict["org_id"],)).fetchone())
    conn.close()

    bundle = _build_project_bundle(cp_dict["project_id"])
    # Respect client visibility settings (e.g., mask vendor identities if disabled)
    if not cp_dict["show_vendor_names"]:
        for r in bundle["rfqs"]:
            for idx, q in enumerate(r["quotes"]):
                q["vendor_name"] = f"Shortlisted Vendor #{idx + 1}"
        for s in bundle["selections"]:
            s["vendor_name"] = "Approved Trade Partner"
    return {"portal": cp_dict, "organization": org, "bundle": bundle}


@app.post("/api/client-portal/{slug}/approve")
def approve_from_client_portal(slug: str, payload: ClientApprovalPayload) -> Dict[str, Any]:
    conn = get_conn()
    cp = conn.execute("SELECT * FROM client_portals WHERE portal_slug = ?", (slug,)).fetchone()
    if not cp:
        conn.close()
        raise HTTPException(status_code=404, detail="Client portal not found.")
    cp_dict = row_to_dict(cp)
    if cp_dict["access_token"] != payload.token:
        conn.close()
        raise HTTPException(status_code=403, detail="Invalid client approval token.")
    approved_at = now_iso()
    conn.execute(
        "UPDATE client_portals SET client_approved_at = ?, client_approval_note = ? WHERE id = ?",
        (approved_at, payload.note.strip(), cp_dict["id"]),
    )
    _log_audit(conn, cp_dict["org_id"], cp_dict["client_name"], "client_approved", f"Client approved selection via Single-Client Portal ({slug}).")
    conn.commit()
    conn.close()
    return get_client_portal(slug, payload.token)


@app.post("/api/users")
def create_user(payload: UserCreate) -> Dict[str, Any]:
    email = payload.email.strip().lower()
    if not payload.name.strip() or not email:
        raise HTTPException(status_code=400, detail="Name and email are required.")
    conn = get_conn()
    org = _require_active_access(conn, payload.org_id)
    plan = get_plan(org["plan_id"])
    seat_count = conn.execute("SELECT COUNT(*) FROM users WHERE org_id = ? AND role != 'Vendor'", (payload.org_id,)).fetchone()[0]
    if payload.role != "Vendor" and seat_count >= plan["limits"]["max_team_seats"]:
        conn.close()
        raise HTTPException(status_code=403, detail=f"{plan['name']} plan limit reached ({plan['limits']['max_team_seats']} team seats). Upgrade to add more.")

    if payload.role != "Vendor":
        dup = conn.execute("SELECT 1 FROM users WHERE LOWER(email) = LOWER(?)", (email,)).fetchone()
    else:
        dup = conn.execute("SELECT 1 FROM users WHERE org_id = ? AND LOWER(email) = LOWER(?)", (payload.org_id, email)).fetchone()
    if dup:
        conn.close()
        raise HTTPException(status_code=409, detail=f"A user with email '{email}' already exists.")

    uid = f"u-{uuid.uuid4().hex[:8]}"
    initials = "".join(p[0].upper() for p in payload.name.strip().split() if p)[:2] or "TM"
    created = now_iso()
    raw_pw = payload.password.strip() or "atelier2026"
    if len(raw_pw) < 6:
        conn.close()
        raise HTTPException(status_code=400, detail="Member password must be at least 6 characters.")
    pw_hash = hash_password(raw_pw)
    perms = payload.permissions if payload.permissions is not None else default_permissions_for_role(payload.role)
    conn.execute(
        "INSERT INTO users (id, org_id, name, email, password_hash, role, specialty, company, phone, avatar_initials, permissions_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (uid, payload.org_id, payload.name.strip(), email, pw_hash, payload.role, payload.specialty.strip(), payload.company.strip(), payload.phone.strip(), initials, json.dumps(perms), created),
    )
    _log_audit(conn, payload.org_id, "Admin", "user_onboarded", f"Added {payload.name.strip()} ({payload.role}).")
    conn.commit()
    user = decode_user_dict(row_to_dict(conn.execute("SELECT id, org_id, name, email, role, specialty, company, phone, avatar_initials, permissions_json, created_at FROM users WHERE id = ?", (uid,)).fetchone()))
    conn.close()
    return user


@app.post("/api/users/{user_id}/password")
def update_user_password(user_id: str, payload: UserPasswordUpdate) -> Dict[str, Any]:
    raw_pw = payload.password.strip()
    if len(raw_pw) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")
    conn = get_conn()
    user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not user_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Team member not found.")
    user = row_to_dict(user_row)
    _require_active_access(conn, user["org_id"])
    conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(raw_pw), user_id))
    _log_audit(conn, user["org_id"], "Admin", "user_password_updated", f"Updated login password for {user['name']} ({user['email']}).")
    conn.commit()
    conn.close()
    return {"ok": True}


@app.post("/api/users/{user_id}/permissions")
def update_user_permissions(user_id: str, payload: UserPermissionsUpdate) -> Dict[str, Any]:
    conn = get_conn()
    user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not user_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Team member not found.")
    user = row_to_dict(user_row)
    _require_active_access(conn, user["org_id"])
    clean_perms = list(dict.fromkeys([p.strip() for p in payload.permissions if p.strip()]))
    conn.execute("UPDATE users SET permissions_json = ? WHERE id = ?", (json.dumps(clean_perms), user_id))
    _log_audit(conn, user["org_id"], "Admin", "user_permissions_updated", f"Updated permissions for {user['name']} ({len(clean_perms)} granted).")
    conn.commit()
    updated = decode_user_dict(
        row_to_dict(
            conn.execute(
                "SELECT id, org_id, name, email, role, specialty, company, phone, avatar_initials, permissions_json, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        )
    )
    conn.close()
    return updated


@app.get("/api/vendor/rfqs")
def vendor_all_rfqs(org_id: str = "org-meridian") -> List[Dict[str, Any]]:
    """Returns EVERY RFQ across ALL projects of the business with all bids and live Best Bid (L1) metrics."""
    conn = get_conn()
    rfq_rows = rows_to_dicts(
        conn.execute(
            """SELECT r.*, p.name as project_name, p.client as client_name
               FROM rfqs r JOIN projects p ON r.project_id = p.id
               WHERE r.org_id = ?
               ORDER BY r.created_at DESC""",
            (org_id,),
        ).fetchall()
    )
    result: List[Dict[str, Any]] = []
    for r in rfq_rows:
        pkg_ids = json.loads(r.get("package_ids_json") or "[]")
        vendor_ids = json.loads(r.get("vendor_ids_json") or "[]")
        boq_items: List[Dict[str, Any]] = []
        if pkg_ids:
            placeholders = ",".join(["?"] * len(pkg_ids))
            boq_items = rows_to_dicts(
                conn.execute(
                    f"SELECT * FROM boq_items WHERE package_id IN ({placeholders}) ORDER BY row_number ASC",
                    tuple(pkg_ids),
                ).fetchall()
            )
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
        latest_quotes = [q for q in quotes if q["is_latest"] == 1]
        best_overall = min(latest_quotes, key=lambda x: x["total_amount"]) if latest_quotes else None
        best_line_rates: Dict[str, Dict[str, Any]] = {}
        for item in boq_items:
            bid = item["id"]
            candidates = []
            for q in latest_quotes:
                for qi in q["items"]:
                    if qi["boq_item_id"] == bid and qi["unit_rate"] > 0:
                        candidates.append({
                            "rate": qi["unit_rate"],
                            "vendor_id": q["vendor_id"],
                            "vendor_name": q["vendor_name"],
                            "lead_time_days": qi["lead_time_days"],
                        })
            if candidates:
                best_line_rates[bid] = min(candidates, key=lambda c: c["rate"])

        result.append({
            "id": r["id"],
            "org_id": r["org_id"],
            "project_id": r["project_id"],
            "project_name": r["project_name"],
            "client_name": r["client_name"],
            "rfq_code": r["rfq_code"],
            "title": r["title"],
            "package_ids": pkg_ids,
            "vendor_ids": vendor_ids,
            "due_date": r["due_date"],
            "status": r["status"],
            "notes": r["notes"],
            "created_at": r["created_at"],
            "boq_items": boq_items,
            "quotes": quotes,
            "best_overall_quote_id": best_overall["id"] if best_overall else None,
            "best_overall_amount": best_overall["total_amount"] if best_overall else None,
            "best_overall_vendor_id": best_overall["vendor_id"] if best_overall else None,
            "best_overall_vendor_name": best_overall["vendor_name"] if best_overall else None,
            "best_line_rates": best_line_rates,
        })
    conn.close()
    return result


@app.post("/api/projects")
def create_project(payload: ProjectCreate) -> Dict[str, Any]:
    if not payload.name.strip() or not payload.client.strip():
        raise HTTPException(status_code=400, detail="Project name and client name are required.")
    conn = get_conn()
    org = _require_active_access(conn, payload.org_id)
    plan = get_plan(org["plan_id"])
    proj_count = conn.execute("SELECT COUNT(*) FROM projects WHERE org_id = ?", (payload.org_id,)).fetchone()[0]
    if proj_count >= plan["limits"]["max_active_projects"]:
        conn.close()
        raise HTTPException(
            status_code=403,
            detail=f"{plan['name']} allows {plan['limits']['max_active_projects']} active project(s). Upgrade to Multi-Client Studio to manage multiple client projects.",
        )

    pid = f"proj-{uuid.uuid4().hex[:8]}"
    created = now_iso()
    conn.execute(
        "INSERT INTO projects (id, org_id, name, client, location, area_sqft, boq_route, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'BOQ Intake', ?, ?)",
        (pid, payload.org_id, payload.name.strip(), payload.client.strip(), payload.location.strip(), payload.area_sqft, payload.boq_route, payload.created_by, created),
    )
    _log_audit(conn, payload.org_id, "Admin", "project_created", f"Created project '{payload.name.strip()}' for {payload.client.strip()}.")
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
    if not payload.package_name.strip() or not payload.lines:
        raise HTTPException(status_code=400, detail="Package name and at least one line item are required.")
    for idx, line in enumerate(payload.lines, start=1):
        if not line.description.strip() or not line.unit.strip() or line.quantity <= 0:
            raise HTTPException(status_code=400, detail=f"Line {idx}: description, positive quantity, and unit are required.")

    conn = get_conn()
    proj_row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found.")
    proj = row_to_dict(proj_row)
    org_id = proj["org_id"]
    _require_active_access(conn, org_id)
    pkg_id = f"pkg-{uuid.uuid4().hex[:8]}"
    created = now_iso()
    conn.execute(
        "INSERT INTO packages (id, org_id, project_id, name, source_route, status, created_at) VALUES (?, ?, ?, ?, 'copy_paste', 'ready', ?)",
        (pkg_id, org_id, project_id, payload.package_name.strip(), created),
    )
    for idx, line in enumerate(payload.lines, start=1):
        bid = f"boq-{uuid.uuid4().hex[:8]}"
        code = line.item_code.strip() or f"CP-{idx:02d}"
        conn.execute(
            """INSERT INTO boq_items
            (id, org_id, project_id, package_id, source_route, item_code, description, specification, quantity, unit, package_name, validation_status, validation_error, row_number, created_at)
            VALUES (?, ?, ?, ?, 'copy_paste', ?, ?, ?, ?, ?, ?, 'bypassed', '', ?, ?)""",
            (bid, org_id, project_id, pkg_id, code, line.description.strip(), line.specification.strip(), line.quantity, line.unit.strip(), payload.package_name.strip(), idx, created),
        )
    conn.execute("UPDATE projects SET boq_route = 'copy_paste', status = 'Packages Ready' WHERE id = ?", (project_id,))
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


@app.post("/api/projects/{project_id}/boq/excel-upload")
async def upload_excel_boq(project_id: str, file: UploadFile = File(...)) -> Dict[str, Any]:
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
    conn = get_conn()
    proj_row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found.")
    proj = row_to_dict(proj_row)
    org = _require_active_access(conn, proj["org_id"])
    plan = get_plan(org["plan_id"])
    if int(org["ai_boq_used"]) >= plan["limits"]["max_ai_boq_per_month"]:
        conn.close()
        raise HTTPException(status_code=403, detail=f"Monthly AI BOQ quota reached for {plan['name']}. Upgrade to continue.")
    conn.close()

    if file is not None:
        content = await file.read()
        filename = file.filename or "brief.txt"
    elif raw_text and raw_text.strip():
        content = raw_text.encode("utf-8")
        filename = "brief.txt"
    else:
        raise HTTPException(status_code=400, detail="Provide a file or brief text for AI BOQ drafting.")

    extraction = gemini_extract_boq(filename, content)
    validated = extraction["validated"]
    if not validated:
        raise HTTPException(status_code=400, detail="AI could not extract BOQ lines from the provided input.")

    _store_validated_boq(project_id, validated, "ai_upload")
    conn = get_conn()
    conn.execute("UPDATE organizations SET ai_boq_used = ai_boq_used + 1 WHERE id = ?", (proj["org_id"],))
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


def _store_validated_boq(project_id: str, validated: List[Dict[str, Any]], route: str) -> None:
    conn = get_conn()
    proj_row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found.")
    proj = row_to_dict(proj_row)
    org_id = proj["org_id"]
    _require_active_access(conn, org_id)
    conn.execute("DELETE FROM boq_items WHERE project_id = ? AND package_id IS NULL", (project_id,))
    created = now_iso()
    for item in validated:
        bid = f"boq-{uuid.uuid4().hex[:8]}"
        conn.execute(
            """INSERT INTO boq_items
            (id, org_id, project_id, package_id, source_route, item_code, description, specification, quantity, unit, package_name, validation_status, validation_error, row_number, created_at)
            VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                bid,
                org_id,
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
    conn = get_conn()
    proj_row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found.")
    proj = row_to_dict(proj_row)
    org_id = proj["org_id"]
    _require_active_access(conn, org_id)
    unassigned = rows_to_dicts(
        conn.execute("SELECT * FROM boq_items WHERE project_id = ? AND package_id IS NULL", (project_id,)).fetchall()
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
                "INSERT INTO packages (id, org_id, project_id, name, source_route, status, created_at) VALUES (?, ?, ?, ?, ?, 'ready', ?)",
                (pkg_id, org_id, project_id, pkg_name, item["source_route"], created),
            )
            existing_pkgs[key] = pkg_id
        conn.execute("UPDATE boq_items SET package_id = ? WHERE id = ?", (existing_pkgs[key], item["id"]))

    conn.execute("UPDATE projects SET status = 'Packages Ready' WHERE id = ?", (project_id,))
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


@app.post("/api/projects/{project_id}/rfqs")
def create_rfq(project_id: str, payload: RfqCreate) -> Dict[str, Any]:
    if not payload.package_ids or not payload.vendor_ids:
        raise HTTPException(status_code=400, detail="Select at least one package and one vendor.")

    conn = get_conn()
    proj_row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found.")
    proj = row_to_dict(proj_row)
    org_id = proj["org_id"]
    _require_active_access(conn, org_id)
    count = conn.execute("SELECT COUNT(*) FROM rfqs").fetchone()[0]
    rfq_code = f"RFQ-2026-{104 + count + 1}"
    while conn.execute("SELECT 1 FROM rfqs WHERE rfq_code = ?", (rfq_code,)).fetchone():
        count += 1
        rfq_code = f"RFQ-2026-{104 + count + 1}"

    rid = f"rfq-{uuid.uuid4().hex[:8]}"
    created = now_iso()
    conn.execute(
        "INSERT INTO rfqs (id, org_id, project_id, rfq_code, title, package_ids_json, vendor_ids_json, due_date, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)",
        (rid, org_id, project_id, rfq_code, payload.title.strip(), json.dumps(payload.package_ids), json.dumps(payload.vendor_ids), payload.due_date, payload.notes.strip(), created),
    )
    for pid in payload.package_ids:
        conn.execute("UPDATE packages SET status = 'rfq_issued' WHERE id = ?", (pid,))
    conn.execute("UPDATE projects SET status = 'RFQ Issued' WHERE id = ?", (project_id,))
    _log_audit(conn, org_id, "Purchase", "rfq_created", f"Issued {rfq_code} to {len(payload.vendor_ids)} vendor(s).")
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


@app.get("/api/rfqs/{rfq_id}/rfq.xlsx")
def download_rfq_excel(rfq_id: str, prefill: bool = False) -> Response:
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


@app.post("/api/rfqs/{rfq_id}/dispatch")
def dispatch_rfq_to_vendor(rfq_id: str, payload: DispatchRequest) -> Dict[str, Any]:
    conn = get_conn()
    rfq_row = conn.execute("SELECT * FROM rfqs WHERE id = ?", (rfq_id,)).fetchone()
    vendor_row = conn.execute("SELECT * FROM users WHERE id = ?", (payload.vendor_id,)).fetchone()
    if not rfq_row or not vendor_row:
        conn.close()
        raise HTTPException(status_code=404, detail="RFQ or Vendor not found.")

    rfq = row_to_dict(rfq_row)
    vendor = row_to_dict(vendor_row)
    project = row_to_dict(conn.execute("SELECT * FROM projects WHERE id = ?", (rfq["project_id"],)).fetchone())
    pkg_ids = json.loads(rfq["package_ids_json"])
    placeholders = ",".join("?" for _ in pkg_ids)
    packages = rows_to_dicts(conn.execute(f"SELECT * FROM packages WHERE id IN ({placeholders})", pkg_ids).fetchall())
    items = rows_to_dicts(conn.execute(f"SELECT * FROM boq_items WHERE package_id IN ({placeholders}) ORDER BY row_number ASC", pkg_ids).fetchall())
    excel_bytes = generate_rfq_excel(rfq, project, packages, items)

    magic_token = create_token({"rfq_id": rfq["id"], "rfq_code": rfq["rfq_code"], "vendor_id": vendor["id"], "org_id": rfq["org_id"]}, ttl_seconds=86400 * 30)

    if payload.channel == "Email":
        result = send_rfq_email(vendor["email"], vendor["name"], rfq["rfq_code"], rfq["title"], rfq["due_date"], excel_bytes)
    else:
        result = send_rfq_whatsapp(vendor.get("phone", ""), vendor["name"], rfq["rfq_code"], rfq["title"], rfq["due_date"])

    _log_audit(conn, rfq["org_id"], "Purchase", "rfq_dispatched", f"Dispatched {rfq['rfq_code']}.xlsx to {vendor['name']} via {payload.channel} ({result['mode']}).")
    conn.commit()
    conn.close()
    return {"dispatch": result, "vendor_magic_token": magic_token}


@app.get("/api/vendor-link/{token}")
def verify_vendor_magic_link(token: str) -> Dict[str, Any]:
    data = verify_token(token)
    if not data or not data.get("rfq_id"):
        raise HTTPException(status_code=401, detail="Invalid or expired vendor magic link.")
    conn = get_conn()
    rfq_row = conn.execute("SELECT * FROM rfqs WHERE id = ?", (data["rfq_id"],)).fetchone()
    vendor_row = conn.execute("SELECT id, org_id, name, email, role, specialty, company, avatar_initials, created_at FROM users WHERE id = ?", (data["vendor_id"],)).fetchone()
    if not rfq_row or not vendor_row:
        conn.close()
        raise HTTPException(status_code=404, detail="RFQ invitation or vendor profile not found.")
    rfq = row_to_dict(rfq_row)
    vendor = row_to_dict(vendor_row)
    org = row_to_dict(conn.execute("SELECT id, name, slug, brand_color FROM organizations WHERE id = ?", (rfq["org_id"],)).fetchone())
    conn.close()
    bundle = _build_project_bundle(rfq["project_id"])
    # Strictly scope bundle to ONLY this RFQ and ONLY this vendor's own quotes (no competitor bids)
    scoped_rfqs = []
    for r in bundle["rfqs"]:
        if r["id"] == rfq["id"]:
            r_copy = dict(r)
            r_copy["quotes"] = [q for q in r["quotes"] if q["vendor_id"] == vendor["id"]]
            scoped_rfqs.append(r_copy)
    bundle["rfqs"] = scoped_rfqs
    bundle["selections"] = []
    return {"rfq_code": rfq["rfq_code"], "organization": org, "vendor": vendor, "bundle": bundle}


@app.post("/api/quotes/upload-excel")
async def upload_quote_excel(
    file: UploadFile = File(...),
    vendor_id: str = Form(...),
    channel: str = Form("Email"),
    notes: str = Form(""),
) -> Dict[str, Any]:
    content = await file.read()
    return _process_excel_quote_bytes(content, file.filename or "quote.xlsx", vendor_id, channel, notes)


@app.post("/api/webhooks/email-inbound")
@app.post("/api/webhooks/whatsapp-inbound")
def inbound_quote_webhook(payload: InboundWebhookPayload) -> Dict[str, Any]:
    """Webhook endpoint for Resend/Postmark email replies or WhatsApp Business Cloud API media replies."""
    raw_bytes = base64.b64decode(payload.file_base64)
    conn = get_conn()
    vendor_row = None
    if payload.sender_email:
        vendor_row = conn.execute("SELECT * FROM users WHERE LOWER(email) = LOWER(?)", (payload.sender_email.strip(),)).fetchone()
    if not vendor_row and payload.sender_phone:
        vendor_row = conn.execute("SELECT * FROM users WHERE phone = ?", (payload.sender_phone.strip(),)).fetchone()
    if not vendor_row:
        vendor_row = conn.execute("SELECT * FROM users WHERE role = 'Vendor' LIMIT 1").fetchone()
    conn.close()
    if not vendor_row:
        raise HTTPException(status_code=404, detail="Could not resolve vendor from inbound sender.")

    return _process_excel_quote_bytes(
        raw_bytes,
        payload.filename,
        vendor_row["id"],
        payload.channel,
        f"Auto-captured via inbound {payload.channel} webhook",
    )


def _process_excel_quote_bytes(
    content: bytes,
    filename: str,
    vendor_id: str,
    channel: str,
    notes: str,
) -> Dict[str, Any]:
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
        notes=notes or f"Auto-captured from returned Excel ({filename})",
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
    conn = get_conn()
    rfq = conn.execute("SELECT * FROM rfqs WHERE UPPER(rfq_code) = UPPER(?)", (payload.rfq_code.strip(),)).fetchone()
    if not rfq:
        conn.close()
        raise HTTPException(status_code=404, detail=f"No RFQ matched code '{payload.rfq_code}'")

    rfq_dict = row_to_dict(rfq)
    org_id = rfq_dict["org_id"]
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    if rfq_dict["status"] == "awarded":
        conn.close()
        raise HTTPException(status_code=400, detail=f"RFQ {rfq_dict['rfq_code']} has already been awarded and is closed for revisions.")
    if rfq_dict["due_date"] < today_str:
        conn.close()
        raise HTTPException(status_code=400, detail=f"RFQ {rfq_dict['rfq_code']} is past its due date ({rfq_dict['due_date']}). Revisions are closed.")
    if not payload.items:
        conn.close()
        raise HTTPException(status_code=400, detail="Provide at least one BOQ line rate.")
    if any(qi.unit_rate < 0 for qi in payload.items):
        conn.close()
        raise HTTPException(status_code=400, detail="Unit rates cannot be negative.")

    vendor = conn.execute("SELECT * FROM users WHERE id = ?", (payload.vendor_id,)).fetchone()
    if not vendor:
        conn.close()
        raise HTTPException(status_code=404, detail="Vendor not found.")
    vendor_dict = row_to_dict(vendor)
    project = row_to_dict(conn.execute("SELECT * FROM projects WHERE id = ?", (rfq_dict["project_id"],)).fetchone())

    max_ver = conn.execute(
        "SELECT COALESCE(MAX(version), 0) FROM quotes WHERE rfq_id = ? AND vendor_id = ?",
        (rfq_dict["id"], payload.vendor_id),
    ).fetchone()[0]
    next_ver = int(max_ver) + 1

    conn.execute("UPDATE quotes SET is_latest = 0 WHERE rfq_id = ? AND vendor_id = ?", (rfq_dict["id"], payload.vendor_id))

    qid = f"q-{uuid.uuid4().hex[:8]}"
    submitted = now_iso()
    subtotal = 0.0
    item_rows = []

    for qi in payload.items:
        boq_item = conn.execute("SELECT * FROM boq_items WHERE id = ?", (qi.boq_item_id,)).fetchone()
        if not boq_item:
            continue
        boq_dict = row_to_dict(boq_item)
        qty = float(boq_dict["quantity"] or 1)
        amt = round(qty * float(qi.unit_rate), 2)
        subtotal += amt
        item_rows.append((f"qi-{uuid.uuid4().hex[:8]}", qid, qi.boq_item_id, qi.unit_rate, amt, qi.lead_time_days, qi.remarks, boq_dict))

    conn.execute(
        "INSERT INTO quotes (id, org_id, rfq_id, rfq_code, vendor_id, version, channel, submitted_at, notes, gst_percent, freight_amount, total_amount, is_latest) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)",
        (qid, org_id, rfq_dict["id"], rfq_dict["rfq_code"], payload.vendor_id, next_ver, payload.channel, submitted, payload.notes.strip(), payload.gst_percent, payload.freight_amount, round(subtotal, 2)),
    )

    recorded_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for qi_id, q_id, b_id, rate, amt, lead, rem, boq_dict in item_rows:
        conn.execute(
            "INSERT INTO quote_items (id, quote_id, boq_item_id, unit_rate, amount, lead_time_days, remarks) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (qi_id, q_id, b_id, rate, amt, lead, rem),
        )
        conn.execute(
            "INSERT INTO price_history (id, org_id, item_name, normalized_key, unit, rate, vendor_name, project_name, rfq_code, package_name, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                f"ph-{uuid.uuid4().hex[:8]}",
                org_id,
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
    _log_audit(conn, org_id, vendor_dict["name"], "quote_saved", f"Saved {rfq_dict['rfq_code']} v{next_ver} via {payload.channel}.")
    conn.commit()
    conn.close()
    return _build_project_bundle(rfq_dict["project_id"])


@app.post("/api/projects/{project_id}/selections")
def select_vendors(project_id: str, payload: SelectionCreate) -> Dict[str, Any]:
    if not payload.awards:
        raise HTTPException(status_code=400, detail="No vendor awards specified.")

    conn = get_conn()
    proj_row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not proj_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found.")
    proj = row_to_dict(proj_row)
    org_id = proj["org_id"]
    _require_active_access(conn, org_id)

    rfq_row = conn.execute("SELECT * FROM rfqs WHERE id = ?", (payload.rfq_id,)).fetchone()
    rfq_code = rfq_row["rfq_code"] if rfq_row else payload.rfq_id

    acked_po = conn.execute(
        "SELECT po_number FROM purchase_orders WHERE rfq_id = ? AND status = 'acknowledged' LIMIT 1",
        (payload.rfq_id,),
    ).fetchone()
    if acked_po:
        conn.close()
        raise HTTPException(
            status_code=400,
            detail=f"Vendor selection is locked because {acked_po['po_number']} has already been acknowledged by the vendor.",
        )

    conn.execute("DELETE FROM selections WHERE rfq_id = ?", (payload.rfq_id,))
    conn.execute("DELETE FROM purchase_orders WHERE rfq_id = ?", (payload.rfq_id,))
    selected_at = now_iso()

    awards_by_vendor: Dict[str, List[SelectionItem]] = {}
    for aw in payload.awards:
        sid = f"sel-{uuid.uuid4().hex[:8]}"
        conn.execute(
            """INSERT INTO selections
            (id, org_id, project_id, rfq_id, mode, package_id, boq_item_id, vendor_id, quote_id, awarded_amount, selected_at, handoff_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'po_issued')""",
            (sid, org_id, project_id, payload.rfq_id, payload.mode, aw.package_id, aw.boq_item_id, aw.vendor_id, aw.quote_id, aw.awarded_amount, selected_at),
        )
        conn.execute("UPDATE packages SET status = 'awarded' WHERE id = ?", (aw.package_id,))
        awards_by_vendor.setdefault(aw.vendor_id, []).append(aw)

    project_boq = rows_to_dicts(
        conn.execute("SELECT * FROM boq_items WHERE project_id = ? ORDER BY row_number ASC", (project_id,)).fetchall()
    )
    boq_by_id = {b["id"]: b for b in project_boq}

    for vendor_id, vendor_awards in awards_by_vendor.items():
        v_row = conn.execute("SELECT id, name, email, company FROM users WHERE id = ?", (vendor_id,)).fetchone()
        vendor_name = v_row["name"] if v_row else vendor_id
        vendor_email = v_row["email"] if v_row else ""
        vendor_company = v_row["company"] if v_row else ""

        quote_ids = list({aw.quote_id for aw in vendor_awards if aw.quote_id})
        q_items_map: Dict[Tuple[str, str], Dict[str, Any]] = {}
        gst_percent = 18.0
        for qid in quote_ids:
            q_row = conn.execute("SELECT gst_percent FROM quotes WHERE id = ?", (qid,)).fetchone()
            if q_row and q_row["gst_percent"] is not None:
                gst_percent = float(q_row["gst_percent"])
            for qi in rows_to_dicts(conn.execute("SELECT * FROM quote_items WHERE quote_id = ?", (qid,)).fetchall()):
                q_items_map[(qid, qi["boq_item_id"])] = qi

        po_items: List[Dict[str, Any]] = []
        seen_boq_ids = set()
        for aw in vendor_awards:
            if aw.boq_item_id and aw.boq_item_id in boq_by_id:
                target_items = [boq_by_id[aw.boq_item_id]]
            else:
                target_items = [b for b in project_boq if b["package_id"] == aw.package_id]

            for b in target_items:
                if b["id"] in seen_boq_ids:
                    continue
                seen_boq_ids.add(b["id"])
                qi = q_items_map.get((aw.quote_id, b["id"]))
                qty = float(b.get("quantity") or 1.0)
                unit_rate = float(qi["unit_rate"]) if qi else round(float(aw.awarded_amount) / max(qty, 1.0), 2)
                lead_time = int(qi["lead_time_days"]) if qi else 14
                line_total = round(qty * unit_rate, 2)
                po_items.append(
                    {
                        "package_id": b["package_id"],
                        "boq_item_id": b["id"],
                        "item_code": b["item_code"],
                        "description": b["description"],
                        "specification": b.get("specification") or "",
                        "quantity": qty,
                        "unit": b.get("unit") or "Nos",
                        "unit_rate": unit_rate,
                        "line_total": line_total,
                        "lead_time_days": lead_time,
                    }
                )

        subtotal = round(sum(it["line_total"] for it in po_items), 2) if po_items else round(sum(float(a.awarded_amount) for a in vendor_awards), 2)
        gst_amount = round(subtotal * gst_percent / 100.0, 2)
        total_amount = round(subtotal + gst_amount, 2)

        po_count = conn.execute("SELECT COUNT(*) FROM purchase_orders").fetchone()[0]
        po_number = f"PO-2026-{100 + po_count + 1}"
        while conn.execute("SELECT 1 FROM purchase_orders WHERE po_number = ?", (po_number,)).fetchone():
            po_count += 1
            po_number = f"PO-2026-{100 + po_count + 1}"

        po_id = f"po-{uuid.uuid4().hex[:8]}"
        conn.execute(
            """INSERT INTO purchase_orders
            (id, org_id, project_id, rfq_id, rfq_code, po_number, vendor_id, vendor_name, vendor_email, vendor_company, subtotal, gst_percent, gst_amount, total_amount, status, notes, issued_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?)""",
            (
                po_id,
                org_id,
                project_id,
                payload.rfq_id,
                rfq_code,
                po_number,
                vendor_id,
                vendor_name,
                vendor_email,
                vendor_company,
                subtotal,
                gst_percent,
                gst_amount,
                total_amount,
                f"Auto-issued from {payload.mode} award on {rfq_code}",
                selected_at,
            ),
        )
        for pi in po_items:
            conn.execute(
                """INSERT INTO purchase_order_items
                (id, po_id, package_id, boq_item_id, item_code, description, specification, quantity, unit, unit_rate, line_total, lead_time_days)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    f"poi-{uuid.uuid4().hex[:8]}",
                    po_id,
                    pi["package_id"],
                    pi["boq_item_id"],
                    pi["item_code"],
                    pi["description"],
                    pi["specification"],
                    pi["quantity"],
                    pi["unit"],
                    pi["unit_rate"],
                    pi["line_total"],
                    pi["lead_time_days"],
                ),
            )

        _create_notification(
            conn,
            org_id,
            vendor_id,
            "Vendor",
            "po_issued",
            f"Purchase Order {po_number} Issued",
            f"{proj['name']} awarded {po_number} (Rs.{total_amount:,.0f} incl. GST) for {rfq_code}. Open My Purchase Orders to download & acknowledge.",
            "vendor_portal",
            po_id,
        )

    conn.execute("UPDATE rfqs SET status = 'awarded' WHERE id = ?", (payload.rfq_id,))
    conn.execute("UPDATE projects SET status = 'Purchase Order Issued' WHERE id = ?", (project_id,))
    _log_audit(conn, org_id, "Purchase", "vendor_selected", f"Confirmed {payload.mode} vendor selection & issued {len(awards_by_vendor)} PO(s) for {rfq_code}.")
    conn.commit()
    conn.close()
    return _build_project_bundle(project_id)


@app.get("/api/rfqs/{rfq_id}/award-export")
def export_award_payload(rfq_id: str) -> Dict[str, Any]:
    """Structured JSON handoff payload for external PO software (Zoho Books / Tally / ERP)."""
    conn = get_conn()
    rfq_row = conn.execute("SELECT * FROM rfqs WHERE id = ?", (rfq_id,)).fetchone()
    if not rfq_row:
        conn.close()
        raise HTTPException(status_code=404, detail="RFQ not found.")
    rfq = row_to_dict(rfq_row)
    project = row_to_dict(conn.execute("SELECT * FROM projects WHERE id = ?", (rfq["project_id"],)).fetchone())
    selections = rows_to_dicts(
        conn.execute(
            """SELECT s.*, u.name as vendor_name, u.email as vendor_email, b.description as item_description, b.item_code, b.quantity, b.unit
               FROM selections s
               JOIN users u ON s.vendor_id = u.id
               LEFT JOIN boq_items b ON s.boq_item_id = b.id
               WHERE s.rfq_id = ?""",
            (rfq_id,),
        ).fetchall()
    )
    conn.close()
    return {
        "handoff_target": "external_po_software",
        "rfq_code": rfq["rfq_code"],
        "project": project["name"],
        "client": project["client"],
        "exported_at": now_iso(),
        "awards": selections,
    }


@app.get("/api/price-history")
def get_price_history(org_id: str = "org-meridian", q: str = "") -> List[Dict[str, Any]]:
    conn = get_conn()
    if q.strip():
        like = f"%{q.strip().lower()}%"
        rows = rows_to_dicts(
            conn.execute(
                "SELECT * FROM price_history WHERE org_id = ? AND (LOWER(item_name) LIKE ? OR LOWER(package_name) LIKE ? OR LOWER(vendor_name) LIKE ?) ORDER BY recorded_at DESC",
                (org_id, like, like, like),
            ).fetchall()
        )
    else:
        rows = rows_to_dicts(conn.execute("SELECT * FROM price_history WHERE org_id = ? ORDER BY recorded_at DESC", (org_id,)).fetchall())
    conn.close()
    return rows


# --- Purchase Orders & Notifications ---


@app.get("/api/purchase-orders")
def list_purchase_orders(
    org_id: str = "org-meridian",
    vendor_id: Optional[str] = None,
    project_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    conn = get_conn()
    clauses = ["po.org_id = ?"]
    params: List[Any] = [org_id]
    if vendor_id:
        clauses.append("po.vendor_id = ?")
        params.append(vendor_id)
    if project_id:
        clauses.append("po.project_id = ?")
        params.append(project_id)
    sql = f"""SELECT po.*, pr.name as project_name, pr.location as project_location
              FROM purchase_orders po
              JOIN projects pr ON po.project_id = pr.id
              WHERE {' AND '.join(clauses)}
              ORDER BY po.issued_at DESC"""
    pos = _attach_po_items(conn, rows_to_dicts(conn.execute(sql, params).fetchall()))
    conn.close()
    return pos


@app.get("/api/purchase-orders/{po_id}/po.xlsx")
def download_po_excel(po_id: str) -> Response:
    from boq_engine import generate_po_excel

    conn = get_conn()
    po_row = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
    if not po_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Purchase Order not found.")
    po = _attach_po_items(conn, [row_to_dict(po_row)])[0]
    org = row_to_dict(conn.execute("SELECT * FROM organizations WHERE id = ?", (po["org_id"],)).fetchone())
    proj = row_to_dict(conn.execute("SELECT * FROM projects WHERE id = ?", (po["project_id"],)).fetchone())
    conn.close()

    content = generate_po_excel(po, org, proj)
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{po["po_number"]}.xlsx"'},
    )


@app.get("/api/purchase-orders/{po_id}/po.pdf")
def download_po_pdf(po_id: str) -> Response:
    from boq_engine import generate_po_pdf

    conn = get_conn()
    po_row = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
    if not po_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Purchase Order not found.")
    po = _attach_po_items(conn, [row_to_dict(po_row)])[0]
    org = row_to_dict(conn.execute("SELECT * FROM organizations WHERE id = ?", (po["org_id"],)).fetchone())
    proj = row_to_dict(conn.execute("SELECT * FROM projects WHERE id = ?", (po["project_id"],)).fetchone())
    conn.close()

    content = generate_po_pdf(po, org, proj)
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{po["po_number"]}.pdf"'},
    )


@app.get("/api/payments/{payment_id}/invoice.pdf")
def download_invoice_pdf(payment_id: str) -> Response:
    import re
    from boq_engine import generate_invoice_pdf

    conn = get_conn()
    pay_row = conn.execute("SELECT * FROM payments WHERE id = ?", (payment_id,)).fetchone()
    if not pay_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Payment / Invoice not found.")
    payment = row_to_dict(pay_row)
    org = row_to_dict(conn.execute("SELECT * FROM organizations WHERE id = ?", (payment["org_id"],)).fetchone())
    conn.close()

    plan = get_plan(payment["plan_id"])
    ref_safe = re.sub(r"[^A-Za-z0-9_-]", "_", payment.get("payment_reference") or payment["id"])
    content = generate_invoice_pdf(payment, org, plan["name"])
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="Atelier_Invoice_{ref_safe}.pdf"'},
    )


@app.post("/api/purchase-orders/{po_id}/acknowledge")
def acknowledge_purchase_order(po_id: str, payload: PoAckPayload) -> Dict[str, Any]:
    conn = get_conn()
    po_row = conn.execute("SELECT * FROM purchase_orders WHERE id = ?", (po_id,)).fetchone()
    if not po_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Purchase Order not found.")
    po = row_to_dict(po_row)
    if payload.vendor_id and po["vendor_id"] != payload.vendor_id:
        conn.close()
        raise HTTPException(status_code=403, detail="Only the awarded vendor can acknowledge this PO.")

    ack_at = now_iso()
    note = payload.note.strip() or "Order accepted & delivery schedule confirmed."
    conn.execute(
        "UPDATE purchase_orders SET status = 'acknowledged', acknowledged_at = ?, vendor_note = ? WHERE id = ?",
        (ack_at, note, po_id),
    )
    _create_notification(
        conn,
        po["org_id"],
        "",
        "Purchase",
        "po_acknowledged",
        f"{po['po_number']} Acknowledged by {po['vendor_name']}",
        f"{po['vendor_name']} acknowledged {po['po_number']} ({po['rfq_code']}): {note}",
        "rfqs",
        po_id,
    )
    _log_audit(conn, po["org_id"], po["vendor_name"], "po_acknowledged", f"Acknowledged {po['po_number']}: {note}")
    conn.commit()
    updated = _attach_po_items(
        conn,
        rows_to_dicts(
            conn.execute(
                """SELECT po.*, pr.name as project_name, pr.location as project_location
                   FROM purchase_orders po
                   JOIN projects pr ON po.project_id = pr.id
                   WHERE po.id = ?""",
                (po_id,),
            ).fetchall()
        ),
    )[0]
    conn.close()
    return updated


@app.get("/api/notifications")
def list_notifications(
    org_id: str = "org-meridian",
    user_id: str = "",
    role: str = "",
) -> List[Dict[str, Any]]:
    conn = get_conn()
    if role == "Vendor":
        rows = rows_to_dicts(
            conn.execute(
                "SELECT * FROM notifications WHERE org_id = ? AND recipient_user_id = ? AND category != 'po_dispatched' ORDER BY created_at DESC LIMIT 40",
                (org_id, user_id),
            ).fetchall()
        )
    elif role == "Admin":
        rows = rows_to_dicts(
            conn.execute(
                "SELECT * FROM notifications WHERE org_id = ? AND category != 'po_dispatched' AND (recipient_user_id = ? OR (recipient_user_id = '' AND recipient_role != 'Vendor')) ORDER BY created_at DESC LIMIT 40",
                (org_id, user_id),
            ).fetchall()
        )
    else:
        rows = rows_to_dicts(
            conn.execute(
                "SELECT * FROM notifications WHERE org_id = ? AND category != 'po_dispatched' AND (recipient_user_id = ? OR (recipient_user_id = '' AND (recipient_role = '' OR recipient_role = ?))) ORDER BY created_at DESC LIMIT 40",
                (org_id, user_id, role),
            ).fetchall()
        )
    conn.close()
    for r in rows:
        r["is_read"] = bool(r["is_read"])
    return rows


@app.post("/api/notifications/{notif_id}/read")
def mark_notification_read(notif_id: str) -> Dict[str, Any]:
    conn = get_conn()
    conn.execute("UPDATE notifications SET is_read = 1 WHERE id = ?", (notif_id,))
    conn.commit()
    conn.close()
    return {"ok": True}


@app.post("/api/notifications/read-all")
def mark_all_notifications_read(org_id: str = "org-meridian", user_id: str = "", role: str = "") -> Dict[str, Any]:
    conn = get_conn()
    if role == "Vendor":
        conn.execute("UPDATE notifications SET is_read = 1 WHERE org_id = ? AND recipient_user_id = ?", (org_id, user_id))
    elif role == "Admin":
        conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE org_id = ? AND (recipient_user_id = ? OR (recipient_user_id = '' AND recipient_role != 'Vendor'))",
            (org_id, user_id),
        )
    else:
        conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE org_id = ? AND (recipient_user_id = ? OR (recipient_user_id = '' AND (recipient_role = '' OR recipient_role = ?)))",
            (org_id, user_id, role),
        )
    conn.commit()
    conn.close()
    return {"ok": True}
