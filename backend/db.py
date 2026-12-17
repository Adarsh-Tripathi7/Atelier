import json
import os
import sqlite3
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence

from auth import hash_password

DB_PATH = Path(os.getenv("ATELIER_DB_PATH") or str(Path(__file__).parent / "rfq_system.db"))
SCHEMA_VERSION = 5


def _get_database_url() -> str:
    raw = (os.getenv("DATABASE_URL") or os.getenv("ATELIER_DATABASE_URL") or "").strip()
    if raw.startswith("postgres://"):
        raw = "postgresql://" + raw[len("postgres://"):]
    return raw


def is_postgres() -> bool:
    return bool(_get_database_url())


def _translate_placeholders(sql: str) -> str:
    """Convert SQLite '?' bind placeholders to psycopg '%s' outside string literals."""
    out: List[str] = []
    in_quote = False
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        if ch == "'":
            out.append(ch)
            if in_quote and i + 1 < n and sql[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_quote = not in_quote
        elif ch == "?" and not in_quote:
            out.append("%s")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


class CompatRow(dict):
    """Dict row that also supports integer positional indexing like sqlite3.Row."""

    def __getitem__(self, key: Any) -> Any:
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)


def _norm_params(params: Optional[Sequence[Any]]) -> Optional[tuple]:
    if not params:
        return None
    return tuple(int(p) if isinstance(p, bool) else p for p in params)


class PgCursorWrapper:
    def __init__(self, cur: Any) -> None:
        self._cur = cur

    def execute(self, sql: str, params: Optional[Sequence[Any]] = None) -> "PgCursorWrapper":
        pg_sql = _translate_placeholders(sql)
        norm = _norm_params(params)
        if norm is not None:
            self._cur.execute(pg_sql, norm)
        else:
            self._cur.execute(pg_sql)
        return self

    def executemany(self, sql: str, seq_of_params: Iterable[Sequence[Any]]) -> "PgCursorWrapper":
        pg_sql = _translate_placeholders(sql)
        norm_seq = [tuple(int(p) if isinstance(p, bool) else p for p in row) for row in seq_of_params]
        self._cur.executemany(pg_sql, norm_seq)
        return self

    def fetchone(self) -> Optional[CompatRow]:
        row = self._cur.fetchone()
        return CompatRow(row) if row is not None else None

    def fetchall(self) -> List[CompatRow]:
        return [CompatRow(r) for r in self._cur.fetchall()]


class PgConnWrapper:
    def __init__(self, conn: Any) -> None:
        self._conn = conn

    def cursor(self) -> PgCursorWrapper:
        return PgCursorWrapper(self._conn.cursor())

    def execute(self, sql: str, params: Optional[Sequence[Any]] = None) -> PgCursorWrapper:
        cur = self.cursor()
        cur.execute(sql, params)
        return cur

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()

DEFAULT_ROLE_PERMISSIONS: Dict[str, List[str]] = {
    "Admin": ["overview", "boq", "rfqs", "price_history", "manage_team", "billing", "client_portal"],
    "Design & Techno-Commercial": ["overview", "boq", "price_history"],
    "Purchase": ["overview", "rfqs", "price_history"],
    "Client": ["client_portal"],
    "Vendor": ["vendor_portal"],
}


def default_permissions_for_role(role: str) -> List[str]:
    return list(DEFAULT_ROLE_PERMISSIONS.get(role, ["overview"]))


def get_conn() -> Any:
    db_url = _get_database_url()
    if db_url:
        import time
        import psycopg
        from psycopg.rows import dict_row

        last_exc: Optional[Exception] = None
        for attempt in range(3):
            try:
                conn = psycopg.connect(
                    db_url,
                    row_factory=dict_row,
                    autocommit=False,
                    connect_timeout=10,
                )
                return PgConnWrapper(conn)
            except Exception as exc:
                last_exc = exc
                if attempt < 2:
                    time.sleep(1.0)
        raise last_exc  # type: ignore[misc]

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


TABLES_DDL: List[str] = [
    """CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        portal_mode TEXT NOT NULL DEFAULT 'multi_client',
        brand_color TEXT NOT NULL DEFAULT '#ff385c',
        custom_domain TEXT DEFAULT '',
        plan_id TEXT NOT NULL DEFAULT 'multi_studio',
        subscription_status TEXT NOT NULL DEFAULT 'active',
        access_granted INTEGER NOT NULL DEFAULT 1,
        current_period_end TEXT DEFAULT '',
        last_payment_ref TEXT DEFAULT '',
        ai_boq_used INTEGER NOT NULL DEFAULT 2,
        billing_provider TEXT DEFAULT 'stripe_test',
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        amount_inr INTEGER NOT NULL,
        amount_usd INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'INR',
        provider TEXT NOT NULL,
        status TEXT NOT NULL,
        payment_reference TEXT DEFAULT '',
        checkout_url TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        paid_at TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        password_hash TEXT DEFAULT '',
        role TEXT NOT NULL,
        specialty TEXT DEFAULT '',
        company TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        avatar_initials TEXT NOT NULL,
        permissions_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        name TEXT NOT NULL,
        client TEXT NOT NULL,
        location TEXT NOT NULL,
        area_sqft INTEGER DEFAULT 0,
        boq_route TEXT DEFAULT 'excel',
        status TEXT NOT NULL,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS client_portals (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        client_name TEXT NOT NULL,
        portal_slug TEXT UNIQUE NOT NULL,
        access_token TEXT NOT NULL,
        show_vendor_names INTEGER NOT NULL DEFAULT 1,
        show_unit_rates INTEGER NOT NULL DEFAULT 1,
        allow_client_approval INTEGER NOT NULL DEFAULT 1,
        client_approved_at TEXT DEFAULT '',
        client_approval_note TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS packages (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        source_route TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS boq_items (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        package_id TEXT,
        source_route TEXT NOT NULL,
        item_code TEXT NOT NULL,
        description TEXT NOT NULL,
        specification TEXT DEFAULT '',
        quantity REAL,
        unit TEXT DEFAULT '',
        package_name TEXT DEFAULT '',
        validation_status TEXT NOT NULL,
        validation_error TEXT DEFAULT '',
        row_number INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS rfqs (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        rfq_code TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        package_ids_json TEXT NOT NULL,
        vendor_ids_json TEXT NOT NULL,
        due_date TEXT NOT NULL,
        status TEXT NOT NULL,
        notes TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS quotes (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        rfq_id TEXT NOT NULL,
        rfq_code TEXT NOT NULL,
        vendor_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        channel TEXT NOT NULL,
        submitted_at TEXT NOT NULL,
        notes TEXT DEFAULT '',
        gst_percent REAL NOT NULL DEFAULT 18.0,
        freight_amount REAL NOT NULL DEFAULT 0.0,
        total_amount REAL NOT NULL,
        is_latest INTEGER NOT NULL DEFAULT 1,
        FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE CASCADE,
        FOREIGN KEY (vendor_id) REFERENCES users(id)
    )""",
    """CREATE TABLE IF NOT EXISTS quote_items (
        id TEXT PRIMARY KEY,
        quote_id TEXT NOT NULL,
        boq_item_id TEXT NOT NULL,
        unit_rate REAL NOT NULL,
        amount REAL NOT NULL,
        lead_time_days INTEGER DEFAULT 14,
        remarks TEXT DEFAULT '',
        FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
        FOREIGN KEY (boq_item_id) REFERENCES boq_items(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS selections (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        rfq_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        package_id TEXT,
        boq_item_id TEXT,
        vendor_id TEXT NOT NULL,
        quote_id TEXT NOT NULL,
        awarded_amount REAL NOT NULL,
        selected_at TEXT NOT NULL,
        handoff_status TEXT NOT NULL DEFAULT 'ready_for_external_po',
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS price_history (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        item_name TEXT NOT NULL,
        normalized_key TEXT NOT NULL,
        unit TEXT NOT NULL,
        rate REAL NOT NULL,
        vendor_name TEXT NOT NULL,
        project_name TEXT NOT NULL,
        rfq_code TEXT NOT NULL,
        package_name TEXT NOT NULL,
        recorded_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        action TEXT NOT NULL,
        details TEXT NOT NULL,
        created_at TEXT NOT NULL
    )""",
    """CREATE TABLE IF NOT EXISTS purchase_orders (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        rfq_id TEXT NOT NULL,
        rfq_code TEXT NOT NULL,
        po_number TEXT NOT NULL UNIQUE,
        vendor_id TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_email TEXT NOT NULL DEFAULT '',
        vendor_company TEXT NOT NULL DEFAULT '',
        subtotal REAL NOT NULL,
        gst_percent REAL NOT NULL DEFAULT 18.0,
        gst_amount REAL NOT NULL DEFAULT 0.0,
        total_amount REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'issued',
        notes TEXT NOT NULL DEFAULT '',
        issued_at TEXT NOT NULL,
        acknowledged_at TEXT NOT NULL DEFAULT '',
        vendor_note TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS purchase_order_items (
        id TEXT PRIMARY KEY,
        po_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        boq_item_id TEXT NOT NULL,
        item_code TEXT NOT NULL,
        description TEXT NOT NULL,
        specification TEXT NOT NULL DEFAULT '',
        quantity REAL NOT NULL,
        unit TEXT NOT NULL,
        unit_rate REAL NOT NULL,
        line_total REAL NOT NULL,
        lead_time_days INTEGER NOT NULL DEFAULT 14,
        FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        org_id TEXT NOT NULL,
        recipient_user_id TEXT NOT NULL DEFAULT '',
        recipient_role TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'po_issued',
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        target_tab TEXT NOT NULL DEFAULT '',
        link_ref TEXT NOT NULL DEFAULT '',
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
    )""",
]


def init_db() -> None:
    if is_postgres():
        conn = get_conn()
        cur = conn.cursor()
        cur.execute(
            """CREATE TABLE IF NOT EXISTS schema_meta (
                id INTEGER PRIMARY KEY,
                version INTEGER NOT NULL
            )"""
        )
        for ddl in TABLES_DDL:
            cur.execute(ddl)
        cur.execute(
            "INSERT INTO schema_meta (id, version) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version",
            (SCHEMA_VERSION,),
        )
        existing = cur.execute("SELECT COUNT(*) FROM organizations").fetchone()[0]
        if existing == 0:
            _seed_data(cur)
        conn.commit()
        conn.close()
        return

    conn = get_conn()
    ver = conn.execute("PRAGMA user_version").fetchone()[0]
    if ver < SCHEMA_VERSION:
        conn.close()
        if DB_PATH.exists():
            DB_PATH.unlink()
        conn = get_conn()

    cur = conn.cursor()
    cur.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    for ddl in TABLES_DDL:
        cur.execute(ddl)

    existing = cur.execute("SELECT COUNT(*) FROM organizations").fetchone()[0]
    if existing == 0:
        _seed_data(cur)

    conn.commit()
    conn.close()


def _seed_data(cur: Any) -> None:
    demo_pw = hash_password("atelier2026")

    orgs = [
        ("org-meridian", "Atelier Meridian Studio", "atelier-meridian", "multi_client", "#ff385c", "portal.ateliermeridian.in", "multi_studio", "active", 1, "2027-01-15T00:00:00Z", "PAY-MERIDIAN-2026", 3, "razorpay", "2026-11-10T08:00:00Z"),
        ("org-kora", "Kora Hospitality (Single-Client)", "kora-hospitality", "single_client", "#0066cc", "", "single_starter", "active", 1, "2027-01-15T00:00:00Z", "PAY-KORA-2026", 0, "upi_manual", "2026-12-01T09:00:00Z"),
    ]
    cur.executemany(
        "INSERT INTO organizations (id, name, slug, portal_mode, brand_color, custom_domain, plan_id, subscription_status, access_granted, current_period_end, last_payment_ref, ai_boq_used, billing_provider, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        orgs,
    )

    seeded_payments = [
        ("pay-meridian-1", "org-meridian", "multi_studio", 8999, 109, "INR", "razorpay", "paid", "PAY-MERIDIAN-2026", "", "Monthly Studio subscription activated", "2026-12-15T09:00:00Z", "2026-12-15T08:55:00Z"),
        ("pay-kora-1", "org-kora", "single_starter", 2999, 39, "INR", "upi_manual", "paid", "PAY-KORA-2026", "", "Single-Client Starter verified via UPI UTR", "2026-12-15T09:30:00Z", "2026-12-15T09:20:00Z"),
    ]
    cur.executemany(
        "INSERT INTO payments (id, org_id, plan_id, amount_inr, amount_usd, currency, provider, status, payment_reference, checkout_url, notes, paid_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        seeded_payments,
    )

    users = [
        ("u-admin-1", "org-meridian", "Meera Nair", "meera@ateliermeridian.in", demo_pw, "Admin", "Principal Director", "Atelier Meridian", "+919845011223", "MN", json.dumps(default_permissions_for_role("Admin")), "2026-11-10T09:00:00Z"),
        ("u-design-1", "org-meridian", "Aarav Kulkarni", "aarav@ateliermeridian.in", demo_pw, "Design & Techno-Commercial", "Lead Estimation Architect", "Atelier Meridian", "+919845022334", "AK", json.dumps(default_permissions_for_role("Design & Techno-Commercial")), "2026-11-10T09:15:00Z"),
        ("u-design-2", "org-meridian", "Diya Menon", "diya@ateliermeridian.in", demo_pw, "Design & Techno-Commercial", "Senior QS & BOQ Specialist", "Atelier Meridian", "+919845033445", "DM", json.dumps(default_permissions_for_role("Design & Techno-Commercial")), "2026-11-11T10:00:00Z"),
        ("u-purch-1", "org-meridian", "Vikramaditya Rao", "vikram@ateliermeridian.in", demo_pw, "Purchase", "Head of Procurement", "Atelier Meridian", "+919845044556", "VR", json.dumps(default_permissions_for_role("Purchase")), "2026-11-11T10:30:00Z"),
        ("u-purch-2", "org-meridian", "Sana Sheikh", "sana@ateliermeridian.in", demo_pw, "Purchase", "Senior Category Buyer", "Atelier Meridian", "+919845055667", "SS", json.dumps(default_permissions_for_role("Purchase")), "2026-11-12T11:00:00Z"),
        ("u-client-1", "org-meridian", "Rohan Kapoor (Client)", "rohan@meridianhospitality.in", demo_pw, "Client", "Project Owner · Meridian Group", "Meridian Hospitality Group", "+919820011122", "RK", json.dumps(default_permissions_for_role("Client")), "2026-11-28T10:00:00Z"),
        ("v-kalawood", "org-meridian", "KalaWood Architectural Joinery", "bids@kalawood.in", demo_pw, "Vendor", "Carpentry & Custom Millwork", "KalaWood Studio Pvt Ltd", "+919811122334", "KW", json.dumps(default_permissions_for_role("Vendor")), "2026-11-12T12:00:00Z"),
        ("v-apex", "org-meridian", "Apex Modular & Joinery", "quotes@apexmodular.in", demo_pw, "Vendor", "Turnkey Millwork & Partitions", "Apex Modular Systems", "+919822233445", "AM", json.dumps(default_permissions_for_role("Vendor")), "2026-11-12T12:15:00Z"),
        ("v-brassform", "org-meridian", "Brass & Form Bespoke", "sales@brassandform.in", demo_pw, "Vendor", "Bespoke Joinery & Metalwork", "Brass & Form Craft", "+919833344556", "BF", json.dumps(default_permissions_for_role("Vendor")), "2026-11-12T12:30:00Z"),
        ("v-lumencraft", "org-meridian", "LumenCraft Architectural", "rfq@lumencraft.in", demo_pw, "Vendor", "Architectural Lighting & Controls", "LumenCraft India", "+919844455667", "LC", json.dumps(default_permissions_for_role("Vendor")), "2026-11-13T09:00:00Z"),
        ("v-stoneterra", "org-meridian", "Stone & Terra Surfaces", "estimates@stoneterra.in", demo_pw, "Vendor", "Natural Stone & Terrazzo", "Stone & Terra Co.", "+919855566778", "ST", json.dumps(default_permissions_for_role("Vendor")), "2026-11-13T09:30:00Z"),
        # Second tenant (Single-Client workspace)
        ("u-kora-admin", "org-kora", "Ananya Deshmukh", "ananya@korahospitality.in", demo_pw, "Admin", "Head of Projects", "Kora Hospitality", "+919820199887", "AD", json.dumps(default_permissions_for_role("Admin")), "2026-12-01T09:05:00Z"),
        ("v-kora-stone", "org-kora", "Stone & Terra Surfaces", "estimates@stoneterra.in", demo_pw, "Vendor", "Natural Stone & Terrazzo", "Stone & Terra Co.", "+919855566778", "ST", json.dumps(default_permissions_for_role("Vendor")), "2026-12-01T09:10:00Z"),
    ]
    cur.executemany(
        "INSERT INTO users (id, org_id, name, email, password_hash, role, specialty, company, phone, avatar_initials, permissions_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        users,
    )

    projects = [
        ("proj-meridian", "org-meridian", "Meridian Flagship Studio — Indiranagar", "Meridian Hospitality Group", "Bengaluru, KA", 6800, "excel", "Comparison Ready", "u-admin-1", "2026-11-28T09:00:00Z"),
        ("proj-aurelia", "org-meridian", "Aurelia Penthouse — Worli Sea Face", "Aurelia Residences", "Mumbai, MH", 4250, "ai_upload", "BOQ Intake", "u-admin-1", "2026-12-08T14:20:00Z"),
        ("proj-kora-1", "org-kora", "Kora Boutique Spa — Goa", "Kora Hospitality", "Assagao, GA", 5400, "excel", "Packages Ready", "u-kora-admin", "2026-12-02T10:00:00Z"),
    ]
    cur.executemany(
        "INSERT INTO projects (id, org_id, name, client, location, area_sqft, boq_route, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        projects,
    )

    portals = [
        ("cp-meridian", "org-meridian", "proj-meridian", "Meridian Hospitality Group", "meridian-indiranagar", "cp_tok_meridian_2026", 1, 1, 1, "", "", "2026-12-01T12:00:00Z"),
        ("cp-aurelia", "org-meridian", "proj-aurelia", "Aurelia Residences", "aurelia-worli", "cp_tok_aurelia_2026", 0, 1, 1, "", "", "2026-12-09T12:00:00Z"),
    ]
    cur.executemany(
        "INSERT INTO client_portals (id, org_id, project_id, client_name, portal_slug, access_token, show_vendor_names, show_unit_rates, allow_client_approval, client_approved_at, client_approval_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        portals,
    )

    packages = [
        ("pkg-joinery", "org-meridian", "proj-meridian", "Architectural Joinery & Millwork", "excel", "rfq_issued", "2026-11-30T10:30:00Z"),
        ("pkg-lighting", "org-meridian", "proj-meridian", "Architectural Lighting & Automation", "excel", "rfq_issued", "2026-11-30T10:30:00Z"),
        ("pkg-stone", "org-meridian", "proj-meridian", "Stone, Terrazzo & Wall Cladding", "excel", "ready", "2026-11-30T10:30:00Z"),
        ("pkg-loungeseating", "org-meridian", "proj-aurelia", "Quick Lounge Loose Furniture", "copy_paste", "ready", "2026-12-10T11:00:00Z"),
        ("pkg-kora-stone", "org-kora", "proj-kora-1", "Goa Laterite & Lime Plaster", "excel", "ready", "2026-12-02T11:00:00Z"),
    ]
    cur.executemany(
        "INSERT INTO packages (id, org_id, project_id, name, source_route, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        packages,
    )

    boq_items = [
        ("boq-101", "org-meridian", "proj-meridian", "pkg-joinery", "excel", "JN-01", "Fluted White Oak Veneer Wall Panelling", "19mm BWR ply backing, 4mm quarter-cut oak veneer, matte PU polish", 640, "Sq.ft", "Architectural Joinery & Millwork", "valid", "", 2, "2026-11-30T10:00:00Z"),
        ("boq-102", "org-meridian", "proj-meridian", "pkg-joinery", "excel", "JN-02", "Executive Boardroom Credenza (3600mm)", "Smoked walnut veneer, honed travertine top, soft-close Blum hardware", 2, "Nos", "Architectural Joinery & Millwork", "valid", "", 3, "2026-11-30T10:00:00Z"),
        ("boq-103", "org-meridian", "proj-meridian", "pkg-joinery", "excel", "JN-03", "Acoustic Slatted Ceiling Baffles", "50x100mm ash wood slats over 25mm black acoustic felt", 420, "R.ft", "Architectural Joinery & Millwork", "valid", "", 4, "2026-11-30T10:00:00Z"),
        ("boq-104", "org-meridian", "proj-meridian", "pkg-joinery", "excel", "JN-04", "Full-Height Concealed Pivot Doors", "2700mm x 1050mm, solid core with Dorma concealed pivot & brass inlay", 6, "Nos", "Architectural Joinery & Millwork", "valid", "", 5, "2026-11-30T10:00:00Z"),
        ("boq-105", "org-meridian", "proj-meridian", "pkg-lighting", "excel", "LT-01", "Recessed Trimless Magnetic Track System", "48V black anodized aluminum profile, DALI-2 dimmable driver", 185, "R.ft", "Architectural Lighting & Automation", "valid", "", 6, "2026-11-30T10:00:00Z"),
        ("boq-106", "org-meridian", "proj-meridian", "pkg-lighting", "excel", "LT-02", "CRI 97+ Linear Wall Washer Modules", "2700K warm architectural LED, UGR < 16 anti-glare optics", 44, "Nos", "Architectural Lighting & Automation", "valid", "", 7, "2026-11-30T10:00:00Z"),
        ("boq-107", "org-meridian", "proj-meridian", "pkg-lighting", "excel", "LT-03", "Bespoke Brass Linear Pendant (2400mm)", "Brushed aged brass housing, opal diffuser, 3000K DALI dimming", 4, "Nos", "Architectural Lighting & Automation", "valid", "", 8, "2026-11-30T10:00:00Z"),
        ("boq-108", "org-meridian", "proj-meridian", "pkg-stone", "excel", "ST-01", "Honed Italian Travertine Slab Flooring", "20mm vein-cut silver travertine, epoxy grouting & diamond honing", 1450, "Sq.ft", "Stone, Terrazzo & Wall Cladding", "valid", "", 9, "2026-11-30T10:00:00Z"),
        ("boq-109", "org-meridian", "proj-meridian", "pkg-stone", "excel", "ST-02", "In-Situ Micro-Terrazzo Feature Wall", "Warm ivory cementitious matrix with 6mm Sienna marble chips", 380, "Sq.ft", "Stone, Terrazzo & Wall Cladding", "valid", "", 10, "2026-11-30T10:00:00Z"),
        ("boq-201", "org-meridian", "proj-aurelia", "pkg-loungeseating", "copy_paste", "FF-01", "Curved Boucle Modular Lounge Sofa", "4.2m radius custom kiln-dried beech frame, Belgian oatmeal boucle", 1, "Set", "Quick Lounge Loose Furniture", "bypassed", "", 1, "2026-12-10T11:00:00Z"),
        ("boq-202", "org-meridian", "proj-aurelia", "pkg-loungeseating", "copy_paste", "FF-02", "Monolithic Travertine Coffee Table", "1400mm diameter, honed Roman travertine drum base", 2, "Nos", "Quick Lounge Loose Furniture", "bypassed", "", 2, "2026-12-10T11:00:00Z"),
        ("boq-301", "org-kora", "proj-kora-1", "pkg-kora-stone", "excel", "KR-01", "Hand-Dressed Goan Laterite Wall Cladding", "50mm thick sealed natural laterite blocks", 1200, "Sq.ft", "Goa Laterite & Lime Plaster", "valid", "", 2, "2026-12-02T11:00:00Z"),
    ]
    cur.executemany(
        """INSERT INTO boq_items
        (id, org_id, project_id, package_id, source_route, item_code, description, specification, quantity, unit, package_name, validation_status, validation_error, row_number, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        boq_items,
    )

    rfqs = [
        ("rfq-104", "org-meridian", "proj-meridian", "RFQ-2026-104", "Meridian Studio — Joinery & Millwork Package", json.dumps(["pkg-joinery"]), json.dumps(["v-kalawood", "v-apex", "v-brassform"]), "2026-12-22", "open", "Include sample board delivery within 7 days of award. Rates inclusive of installation & PU finish.", "2026-12-01T11:00:00Z"),
        ("rfq-105", "org-meridian", "proj-meridian", "RFQ-2026-105", "Meridian Studio — Architectural Lighting Package", json.dumps(["pkg-lighting"]), json.dumps(["v-lumencraft", "v-apex"]), "2026-12-24", "open", "Provide DALI-2 driver warranty certificates (5 yrs) with quote.", "2026-12-03T15:00:00Z"),
    ]
    cur.executemany(
        "INSERT INTO rfqs (id, org_id, project_id, rfq_code, title, package_ids_json, vendor_ids_json, due_date, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        rfqs,
    )

    quotes = [
        ("q-kw-1", "org-meridian", "rfq-104", "RFQ-2026-104", "v-kalawood", 1, "Portal", "2026-12-05T14:10:00Z", "Initial BOQ pricing per architectural drawings.", 18.0, 0.0, 1172800, 0),
        ("q-kw-2", "org-meridian", "rfq-104", "RFQ-2026-104", "v-kalawood", 2, "WhatsApp", "2026-12-09T17:45:00Z", "Revised fluted oak & baffle rates after value-engineering call.", 18.0, 0.0, 1094600, 1),
        ("q-ap-1", "org-meridian", "rfq-104", "RFQ-2026-104", "v-apex", 1, "Portal", "2026-12-07T11:20:00Z", "Factory-finished CNC joinery, 21-day dispatch.", 18.0, 0.0, 1118400, 1),
        ("q-bf-1", "org-meridian", "rfq-104", "RFQ-2026-104", "v-brassform", 1, "Email", "2026-12-08T16:05:00Z", "Bespoke hand-rubbed oil finish on credenzas & brass pivot doors.", 18.0, 0.0, 1142000, 1),
        ("q-lc-1", "org-meridian", "rfq-105", "RFQ-2026-105", "v-lumencraft", 1, "Portal", "2026-12-10T10:30:00Z", "Includes MeanWell DALI-2 drivers & commissioning.", 18.0, 0.0, 541100, 1),
    ]
    cur.executemany(
        "INSERT INTO quotes (id, org_id, rfq_id, rfq_code, vendor_id, version, channel, submitted_at, notes, gst_percent, freight_amount, total_amount, is_latest) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        quotes,
    )

    quote_items = [
        ("qi-1", "q-kw-1", "boq-101", 860, 640 * 860, 18, "A-grade European oak veneer"),
        ("qi-2", "q-kw-1", "boq-102", 142000, 2 * 142000, 24, "Includes travertine slab"),
        ("qi-3", "q-kw-1", "boq-103", 520, 420 * 520, 16, "Ash timber + acoustic backing"),
        ("qi-4", "q-kw-1", "boq-104", 20000, 6 * 20000, 20, "Dorma BTS hardware included"),
        ("qi-5", "q-kw-2", "boq-101", 795, 640 * 795, 18, "Revised bulk veneer lot discount"),
        ("qi-6", "q-kw-2", "boq-102", 136000, 2 * 136000, 22, "Travertine sourced directly"),
        ("qi-7", "q-kw-2", "boq-103", 460, 420 * 460, 16, "Optimized baffle wastage"),
        ("qi-8", "q-kw-2", "boq-104", 20100, 6 * 20100, 20, "Dorma BTS hardware included"),
        ("qi-9", "q-ap-1", "boq-101", 840, 640 * 840, 15, "CNC pre-finished panels"),
        ("qi-10", "q-ap-1", "boq-102", 128000, 2 * 128000, 18, "Best price on credenza"),
        ("qi-11", "q-ap-1", "boq-103", 490, 420 * 490, 14, "Modular clip system"),
        ("qi-12", "q-ap-1", "boq-104", 19800, 6 * 19800, 18, "Standard concealed pivot"),
        ("qi-13", "q-bf-1", "boq-101", 880, 640 * 880, 21, "Hand-finished matte lacquer"),
        ("qi-14", "q-bf-1", "boq-102", 139000, 2 * 139000, 25, "Custom brass edge trim"),
        ("qi-15", "q-bf-1", "boq-103", 470, 420 * 470, 20, "Natural ash oil"),
        ("qi-16", "q-bf-1", "boq-104", 17200, 6 * 17200, 18, "In-house brass inlay fabrication"),
        ("qi-17", "q-lc-1", "boq-105", 1120, 185 * 1120, 12, "48V DALI-2 profile"),
        ("qi-18", "q-lc-1", "boq-106", 4450, 44 * 4450, 12, "CRI 97+ optical louvers"),
        ("qi-19", "q-lc-1", "boq-107", 34525, 4 * 34525, 21, "Custom aged brass"),
    ]
    cur.executemany(
        "INSERT INTO quote_items (id, quote_id, boq_item_id, unit_rate, amount, lead_time_days, remarks) VALUES (?, ?, ?, ?, ?, ?, ?)",
        quote_items,
    )

    history = [
        ("ph-1", "org-meridian", "Fluted White Oak Veneer Wall Panelling", "fluted white oak veneer wall panelling", "Sq.ft", 825, "KalaWood Architectural Joinery", "Solstice Bistro — Indiranagar", "RFQ-2026-078", "Architectural Joinery & Millwork", "2026-09-14"),
        ("ph-2", "org-meridian", "Fluted White Oak Veneer Wall Panelling", "fluted white oak veneer wall panelling", "Sq.ft", 850, "Apex Modular & Joinery", "Kora Wellness Club", "RFQ-2026-091", "Architectural Joinery & Millwork", "2026-10-22"),
        ("ph-3", "org-meridian", "Executive Boardroom Credenza (3600mm)", "executive boardroom credenza", "Nos", 138500, "KalaWood Architectural Joinery", "Verve Capital Office", "RFQ-2026-082", "Architectural Joinery & Millwork", "2026-09-29"),
        ("ph-4", "org-meridian", "Acoustic Slatted Ceiling Baffles", "acoustic slatted ceiling baffles", "R.ft", 485, "Apex Modular & Joinery", "Verve Capital Office", "RFQ-2026-082", "Architectural Joinery & Millwork", "2026-09-29"),
        ("ph-5", "org-meridian", "Full-Height Concealed Pivot Doors", "full-height concealed pivot doors", "Nos", 18900, "Brass & Form Bespoke", "Aurelia Penthouse — Phase 1", "RFQ-2026-096", "Architectural Joinery & Millwork", "2026-11-04"),
        ("ph-6", "org-meridian", "Recessed Trimless Magnetic Track System", "recessed trimless magnetic track system", "R.ft", 1180, "LumenCraft Architectural", "Kora Wellness Club", "RFQ-2026-092", "Architectural Lighting & Automation", "2026-10-25"),
        ("ph-7", "org-meridian", "CRI 97+ Linear Wall Washer Modules", "cri 97 linear wall washer modules", "Nos", 4600, "LumenCraft Architectural", "Solstice Bistro — Indiranagar", "RFQ-2026-079", "Architectural Lighting & Automation", "2026-09-18"),
        ("ph-8", "org-meridian", "Honed Italian Travertine Slab Flooring", "honed italian travertine slab flooring", "Sq.ft", 680, "Stone & Terra Surfaces", "Aurelia Penthouse — Phase 1", "RFQ-2026-097", "Stone, Terrazzo & Wall Cladding", "2026-11-08"),
        ("ph-9", "org-meridian", "In-Situ Micro-Terrazzo Feature Wall", "in-situ micro-terrazzo feature wall", "Sq.ft", 410, "Stone & Terra Surfaces", "Solstice Bistro — Indiranagar", "RFQ-2026-080", "Stone, Terrazzo & Wall Cladding", "2026-09-20"),
        ("ph-10", "org-meridian", "Curved Boucle Modular Lounge Sofa", "curved boucle modular lounge sofa", "Set", 245000, "Brass & Form Bespoke", "Noor Boutique Hotel", "RFQ-2026-064", "Quick Lounge Loose Furniture", "2026-08-19"),
        ("ph-11", "org-meridian", "Monolithic Travertine Coffee Table", "monolithic travertine coffee table", "Nos", 68000, "Stone & Terra Surfaces", "Noor Boutique Hotel", "RFQ-2026-064", "Quick Lounge Loose Furniture", "2026-08-19"),
    ]
    cur.executemany(
        "INSERT INTO price_history (id, org_id, item_name, normalized_key, unit, rate, vendor_name, project_name, rfq_code, package_name, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        history,
    )

    cur.execute(
        "INSERT INTO audit_logs (id, org_id, actor_name, action, details, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        ("aud-1", "org-meridian", "Meera Nair", "org_created", "Initialized Multi-Client Studio subscription and Client Portal.", "2026-11-10T09:00:00Z"),
    )


def decode_user_dict(d: Dict[str, Any]) -> Dict[str, Any]:
    raw_perms = d.pop("permissions_json", None)
    if raw_perms:
        try:
            d["permissions"] = json.loads(raw_perms)
        except Exception:
            d["permissions"] = default_permissions_for_role(d.get("role", ""))
    elif "permissions" not in d:
        d["permissions"] = default_permissions_for_role(d.get("role", ""))
    d.pop("password_hash", None)
    return d


def row_to_dict(row: Any) -> Dict[str, Any]:
    return dict(row)


def rows_to_dicts(rows: Sequence[Any]) -> List[Dict[str, Any]]:
    return [dict(r) for r in rows]
