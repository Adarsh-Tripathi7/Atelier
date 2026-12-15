import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List

DB_PATH = Path(__file__).parent / "rfq_system.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            role TEXT NOT NULL,
            specialty TEXT DEFAULT '',
            company TEXT DEFAULT '',
            avatar_initials TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            client TEXT NOT NULL,
            location TEXT NOT NULL,
            area_sqft INTEGER DEFAULT 0,
            boq_route TEXT DEFAULT 'excel',
            status TEXT NOT NULL,
            created_by TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS packages (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            name TEXT NOT NULL,
            source_route TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS boq_items (
            id TEXT PRIMARY KEY,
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
        );

        CREATE TABLE IF NOT EXISTS rfqs (
            id TEXT PRIMARY KEY,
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
        );

        CREATE TABLE IF NOT EXISTS quotes (
            id TEXT PRIMARY KEY,
            rfq_id TEXT NOT NULL,
            rfq_code TEXT NOT NULL,
            vendor_id TEXT NOT NULL,
            version INTEGER NOT NULL,
            channel TEXT NOT NULL,
            submitted_at TEXT NOT NULL,
            notes TEXT DEFAULT '',
            total_amount REAL NOT NULL,
            is_latest INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY (rfq_id) REFERENCES rfqs(id) ON DELETE CASCADE,
            FOREIGN KEY (vendor_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS quote_items (
            id TEXT PRIMARY KEY,
            quote_id TEXT NOT NULL,
            boq_item_id TEXT NOT NULL,
            unit_rate REAL NOT NULL,
            amount REAL NOT NULL,
            lead_time_days INTEGER DEFAULT 14,
            remarks TEXT DEFAULT '',
            FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
            FOREIGN KEY (boq_item_id) REFERENCES boq_items(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS selections (
            id TEXT PRIMARY KEY,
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
        );

        CREATE TABLE IF NOT EXISTS price_history (
            id TEXT PRIMARY KEY,
            item_name TEXT NOT NULL,
            normalized_key TEXT NOT NULL,
            unit TEXT NOT NULL,
            rate REAL NOT NULL,
            vendor_name TEXT NOT NULL,
            project_name TEXT NOT NULL,
            rfq_code TEXT NOT NULL,
            package_name TEXT NOT NULL,
            recorded_at TEXT NOT NULL
        );
        """
    )

    # Seed only if empty
    existing = cur.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    if existing == 0:
        _seed_data(cur)

    conn.commit()
    conn.close()


def _seed_data(cur: sqlite3.Cursor) -> None:
    users = [
        ("u-admin-1", "Meera Nair", "meera@ateliermeridian.in", "Admin", "Principal Director", "Atelier Meridian", "MN", "2026-11-10T09:00:00Z"),
        ("u-design-1", "Aarav Kulkarni", "aarav@ateliermeridian.in", "Design & Techno-Commercial", "Lead Estimation Architect", "Atelier Meridian", "AK", "2026-11-10T09:15:00Z"),
        ("u-design-2", "Diya Menon", "diya@ateliermeridian.in", "Design & Techno-Commercial", "Senior QS & BOQ Specialist", "Atelier Meridian", "DM", "2026-11-11T10:00:00Z"),
        ("u-purch-1", "Vikramaditya Rao", "vikram@ateliermeridian.in", "Purchase", "Head of Procurement", "Atelier Meridian", "VR", "2026-11-11T10:30:00Z"),
        ("u-purch-2", "Sana Sheikh", "sana@ateliermeridian.in", "Purchase", "Senior Category Buyer", "Atelier Meridian", "SS", "2026-11-12T11:00:00Z"),
        ("v-kalawood", "KalaWood Architectural Joinery", "bids@kalawood.in", "Vendor", "Carpentry & Custom Millwork", "KalaWood Studio Pvt Ltd", "KW", "2026-11-12T12:00:00Z"),
        ("v-apex", "Apex Modular & Joinery", "quotes@apexmodular.in", "Vendor", "Turnkey Millwork & Partitions", "Apex Modular Systems", "AM", "2026-11-12T12:15:00Z"),
        ("v-brassform", "Brass & Form Bespoke", "sales@brassandform.in", "Vendor", "Bespoke Joinery & Metalwork", "Brass & Form Craft", "BF", "2026-11-12T12:30:00Z"),
        ("v-lumencraft", "LumenCraft Architectural", "rfq@lumencraft.in", "Vendor", "Architectural Lighting & Controls", "LumenCraft India", "LC", "2026-11-13T09:00:00Z"),
        ("v-stoneterra", "Stone & Terra Surfaces", "estimates@stoneterra.in", "Vendor", "Natural Stone & Terrazzo", "Stone & Terra Co.", "ST", "2026-11-13T09:30:00Z"),
    ]
    cur.executemany(
        "INSERT INTO users (id, name, email, role, specialty, company, avatar_initials, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        users,
    )

    projects = [
        ("proj-meridian", "Meridian Flagship Studio — Indiranagar", "Meridian Hospitality Group", "Bengaluru, KA", 6800, "excel", "Comparison Ready", "u-admin-1", "2026-11-28T09:00:00Z"),
        ("proj-aurelia", "Aurelia Penthouse — Worli Sea Face", "Aurelia Residences", "Mumbai, MH", 4250, "ai_upload", "BOQ Intake", "u-admin-1", "2026-12-08T14:20:00Z"),
    ]
    cur.executemany(
        "INSERT INTO projects (id, name, client, location, area_sqft, boq_route, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        projects,
    )

    packages = [
        ("pkg-joinery", "proj-meridian", "Architectural Joinery & Millwork", "excel", "rfq_issued", "2026-11-30T10:30:00Z"),
        ("pkg-lighting", "proj-meridian", "Architectural Lighting & Automation", "excel", "rfq_issued", "2026-11-30T10:30:00Z"),
        ("pkg-stone", "proj-meridian", "Stone, Terrazzo & Wall Cladding", "excel", "ready", "2026-11-30T10:30:00Z"),
        ("pkg-loungeseating", "proj-aurelia", "Quick Lounge Loose Furniture", "copy_paste", "ready", "2026-12-10T11:00:00Z"),
    ]
    cur.executemany(
        "INSERT INTO packages (id, project_id, name, source_route, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        packages,
    )

    boq_items = [
        # Project 1 - Joinery
        ("boq-101", "proj-meridian", "pkg-joinery", "excel", "JN-01", "Fluted White Oak Veneer Wall Panelling", "19mm BWR ply backing, 4mm quarter-cut oak veneer, matte PU polish", 640, "Sq.ft", "Architectural Joinery & Millwork", "valid", "", 2, "2026-11-30T10:00:00Z"),
        ("boq-102", "proj-meridian", "pkg-joinery", "excel", "JN-02", "Executive Boardroom Credenza (3600mm)", "Smoked walnut veneer, honed travertine top, soft-close Blum hardware", 2, "Nos", "Architectural Joinery & Millwork", "valid", "", 3, "2026-11-30T10:00:00Z"),
        ("boq-103", "proj-meridian", "pkg-joinery", "excel", "JN-03", "Acoustic Slatted Ceiling Baffles", "50x100mm ash wood slats over 25mm black acoustic felt", 420, "R.ft", "Architectural Joinery & Millwork", "valid", "", 4, "2026-11-30T10:00:00Z"),
        ("boq-104", "proj-meridian", "pkg-joinery", "excel", "JN-04", "Full-Height Concealed Pivot Doors", "2700mm x 1050mm, solid core with Dorma concealed pivot & brass inlay", 6, "Nos", "Architectural Joinery & Millwork", "valid", "", 5, "2026-11-30T10:00:00Z"),
        # Project 1 - Lighting
        ("boq-105", "proj-meridian", "pkg-lighting", "excel", "LT-01", "Recessed Trimless Magnetic Track System", "48V black anodized aluminum profile, DALI-2 dimmable driver", 185, "R.ft", "Architectural Lighting & Automation", "valid", "", 6, "2026-11-30T10:00:00Z"),
        ("boq-106", "proj-meridian", "pkg-lighting", "excel", "LT-02", "CRI 97+ Linear Wall Washer Modules", "2700K warm architectural LED, UGR < 16 anti-glare optics", 44, "Nos", "Architectural Lighting & Automation", "valid", "", 7, "2026-11-30T10:00:00Z"),
        ("boq-107", "proj-meridian", "pkg-lighting", "excel", "LT-03", "Bespoke Brass Linear Pendant (2400mm)", "Brushed aged brass housing, opal diffuser, 3000K DALI dimming", 4, "Nos", "Architectural Lighting & Automation", "valid", "", 8, "2026-11-30T10:00:00Z"),
        # Project 1 - Stone
        ("boq-108", "proj-meridian", "pkg-stone", "excel", "ST-01", "Honed Italian Travertine Slab Flooring", "20mm vein-cut silver travertine, epoxy grouting & diamond honing", 1450, "Sq.ft", "Stone, Terrazzo & Wall Cladding", "valid", "", 9, "2026-11-30T10:00:00Z"),
        ("boq-109", "proj-meridian", "pkg-stone", "excel", "ST-02", "In-Situ Micro-Terrazzo Feature Wall", "Warm ivory cementitious matrix with 6mm Sienna marble chips", 380, "Sq.ft", "Stone, Terrazzo & Wall Cladding", "valid", "", 10, "2026-11-30T10:00:00Z"),
        # Project 2 - Quick copy-paste package
        ("boq-201", "proj-aurelia", "pkg-loungeseating", "copy_paste", "FF-01", "Curved Boucle Modular Lounge Sofa", "4.2m radius custom kiln-dried beech frame, Belgian oatmeal boucle", 1, "Set", "Quick Lounge Loose Furniture", "bypassed", "", 1, "2026-12-10T11:00:00Z"),
        ("boq-202", "proj-aurelia", "pkg-loungeseating", "copy_paste", "FF-02", "Monolithic Travertine Coffee Table", "1400mm diameter, honed Roman travertine drum base", 2, "Nos", "Quick Lounge Loose Furniture", "bypassed", "", 2, "2026-12-10T11:00:00Z"),
    ]
    cur.executemany(
        """INSERT INTO boq_items
        (id, project_id, package_id, source_route, item_code, description, specification, quantity, unit, package_name, validation_status, validation_error, row_number, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        boq_items,
    )

    rfqs = [
        (
            "rfq-104",
            "proj-meridian",
            "RFQ-2026-104",
            "Meridian Studio — Joinery & Millwork Package",
            json.dumps(["pkg-joinery"]),
            json.dumps(["v-kalawood", "v-apex", "v-brassform"]),
            "2026-12-22",
            "open",
            "Include sample board delivery within 7 days of award. Rates inclusive of installation & PU finish.",
            "2026-12-01T11:00:00Z",
        ),
        (
            "rfq-105",
            "proj-meridian",
            "RFQ-2026-105",
            "Meridian Studio — Architectural Lighting Package",
            json.dumps(["pkg-lighting"]),
            json.dumps(["v-lumencraft", "v-apex"]),
            "2026-12-24",
            "open",
            "Provide DALI-2 driver warranty certificates (5 yrs) with quote.",
            "2026-12-03T15:00:00Z",
        ),
    ]
    cur.executemany(
        "INSERT INTO rfqs (id, project_id, rfq_code, title, package_ids_json, vendor_ids_json, due_date, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        rfqs,
    )

    # Quotes: KalaWood v1 (superseded) & v2 (latest via WhatsApp), Apex v1 (Portal), Brass & Form v1 (Email)
    quotes = [
        ("q-kw-1", "rfq-104", "RFQ-2026-104", "v-kalawood", 1, "Portal", "2026-12-05T14:10:00Z", "Initial BOQ pricing per architectural drawings.", 1172800, 0),
        ("q-kw-2", "rfq-104", "RFQ-2026-104", "v-kalawood", 2, "WhatsApp", "2026-12-09T17:45:00Z", "Revised fluted oak & baffle rates after value-engineering call.", 1094600, 1),
        ("q-ap-1", "rfq-104", "RFQ-2026-104", "v-apex", 1, "Portal", "2026-12-07T11:20:00Z", "Factory-finished CNC joinery, 21-day dispatch.", 1118400, 1),
        ("q-bf-1", "rfq-104", "RFQ-2026-104", "v-brassform", 1, "Email", "2026-12-08T16:05:00Z", "Bespoke hand-rubbed oil finish on credenzas & brass pivot doors.", 1142000, 1),
        ("q-lc-1", "rfq-105", "RFQ-2026-105", "v-lumencraft", 1, "Portal", "2026-12-10T10:30:00Z", "Includes MeanWell DALI-2 drivers & commissioning.", 541100, 1),
    ]
    cur.executemany(
        "INSERT INTO quotes (id, rfq_id, rfq_code, vendor_id, version, channel, submitted_at, notes, total_amount, is_latest) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        quotes,
    )

    quote_items = [
        # KalaWood v1
        ("qi-1", "q-kw-1", "boq-101", 860, 640 * 860, 18, "A-grade European oak veneer"),
        ("qi-2", "q-kw-1", "boq-102", 142000, 2 * 142000, 24, "Includes travertine slab"),
        ("qi-3", "q-kw-1", "boq-103", 520, 420 * 520, 16, "Ash timber + acoustic backing"),
        ("qi-4", "q-kw-1", "boq-104", 20000, 6 * 20000, 20, "Dorma BTS hardware included"),
        # KalaWood v2 (revised lower on panelling & baffles, higher on pivot doors)
        ("qi-5", "q-kw-2", "boq-101", 795, 640 * 795, 18, "Revised bulk veneer lot discount"),
        ("qi-6", "q-kw-2", "boq-102", 136000, 2 * 136000, 22, "Travertine sourced directly"),
        ("qi-7", "q-kw-2", "boq-103", 460, 420 * 460, 16, "Optimized baffle wastage"),
        ("qi-8", "q-kw-2", "boq-104", 20100, 6 * 20100, 20, "Dorma BTS hardware included"),
        # Apex v1 (actually cheapest on acoustic baffles & credenza? let's make split-line meaningful!)
        ("qi-9", "q-ap-1", "boq-101", 840, 640 * 840, 15, "CNC pre-finished panels"),
        ("qi-10", "q-ap-1", "boq-102", 128000, 2 * 128000, 18, "Best price on credenza"),
        ("qi-11", "q-ap-1", "boq-103", 490, 420 * 490, 14, "Modular clip system"),
        ("qi-12", "q-ap-1", "boq-104", 19800, 6 * 19800, 18, "Standard concealed pivot"),
        # Brass & Form v1 (cheapest on bespoke brass pivot doors!)
        ("qi-13", "q-bf-1", "boq-101", 880, 640 * 880, 21, "Hand-finished matte lacquer"),
        ("qi-14", "q-bf-1", "boq-102", 139000, 2 * 139000, 25, "Custom brass edge trim"),
        ("qi-15", "q-bf-1", "boq-103", 470, 420 * 470, 20, "Natural ash oil"),
        ("qi-16", "q-bf-1", "boq-104", 17200, 6 * 17200, 18, "In-house brass inlay fabrication"),
        # LumenCraft v1
        ("qi-17", "q-lc-1", "boq-105", 1120, 185 * 1120, 12, "48V DALI-2 profile"),
        ("qi-18", "q-lc-1", "boq-106", 4450, 44 * 4450, 12, "CRI 97+ optical louvers"),
        ("qi-19", "q-lc-1", "boq-107", 34525, 4 * 34525, 21, "Custom aged brass"),
    ]
    cur.executemany(
        "INSERT INTO quote_items (id, quote_id, boq_item_id, unit_rate, amount, lead_time_days, remarks) VALUES (?, ?, ?, ?, ?, ?, ?)",
        quote_items,
    )

    history = [
        ("ph-1", "Fluted White Oak Veneer Wall Panelling", "fluted white oak veneer wall panelling", "Sq.ft", 825, "KalaWood Architectural Joinery", "Solstice Bistro — Indiranagar", "RFQ-2026-078", "Architectural Joinery & Millwork", "2026-09-14"),
        ("ph-2", "Fluted White Oak Veneer Wall Panelling", "fluted white oak veneer wall panelling", "Sq.ft", 850, "Apex Modular & Joinery", "Kora Wellness Club", "RFQ-2026-091", "Architectural Joinery & Millwork", "2026-10-22"),
        ("ph-3", "Executive Boardroom Credenza (3600mm)", "executive boardroom credenza", "Nos", 138500, "KalaWood Architectural Joinery", "Verve Capital Office", "RFQ-2026-082", "Architectural Joinery & Millwork", "2026-09-29"),
        ("ph-4", "Acoustic Slatted Ceiling Baffles", "acoustic slatted ceiling baffles", "R.ft", 485, "Apex Modular & Joinery", "Verve Capital Office", "RFQ-2026-082", "Architectural Joinery & Millwork", "2026-09-29"),
        ("ph-5", "Full-Height Concealed Pivot Doors", "full-height concealed pivot doors", "Nos", 18900, "Brass & Form Bespoke", "Aurelia Penthouse — Phase 1", "RFQ-2026-096", "Architectural Joinery & Millwork", "2026-11-04"),
        ("ph-6", "Recessed Trimless Magnetic Track System", "recessed trimless magnetic track system", "R.ft", 1180, "LumenCraft Architectural", "Kora Wellness Club", "RFQ-2026-092", "Architectural Lighting & Automation", "2026-10-25"),
        ("ph-7", "CRI 97+ Linear Wall Washer Modules", "cri 97 linear wall washer modules", "Nos", 4600, "LumenCraft Architectural", "Solstice Bistro — Indiranagar", "RFQ-2026-079", "Architectural Lighting & Automation", "2026-09-18"),
        ("ph-8", "Honed Italian Travertine Slab Flooring", "honed italian travertine slab flooring", "Sq.ft", 680, "Stone & Terra Surfaces", "Aurelia Penthouse — Phase 1", "RFQ-2026-097", "Stone, Terrazzo & Wall Cladding", "2026-11-08"),
        ("ph-9", "In-Situ Micro-Terrazzo Feature Wall", "in-situ micro-terrazzo feature wall", "Sq.ft", 410, "Stone & Terra Surfaces", "Solstice Bistro — Indiranagar", "RFQ-2026-080", "Stone, Terrazzo & Wall Cladding", "2026-09-20"),
        ("ph-10", "Curved Boucle Modular Lounge Sofa", "curved boucle modular lounge sofa", "Set", 245000, "Brass & Form Bespoke", "Noor Boutique Hotel", "RFQ-2026-064", "Quick Lounge Loose Furniture", "2026-08-19"),
        ("ph-11", "Monolithic Travertine Coffee Table", "monolithic travertine coffee table", "Nos", 68000, "Stone & Terra Surfaces", "Noor Boutique Hotel", "RFQ-2026-064", "Quick Lounge Loose Furniture", "2026-08-19"),
    ]
    cur.executemany(
        "INSERT INTO price_history (id, item_name, normalized_key, unit, rate, vendor_name, project_name, rfq_code, package_name, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        history,
    )


def row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    return dict(row)


def rows_to_dicts(rows: List[sqlite3.Row]) -> List[Dict[str, Any]]:
    return [dict(r) for r in rows]
