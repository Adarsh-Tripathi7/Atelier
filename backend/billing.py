from typing import Any, Dict, List

PLANS: Dict[str, Dict[str, Any]] = {
    "single_starter": {
        "id": "single_starter",
        "name": "Single-Client Starter",
        "portal_mode": "single_client",
        "price_monthly_inr": 2999,
        "price_monthly_usd": 39,
        "tagline": "Dedicated portal for one client or single turnkey project.",
        "limits": {
            "max_active_projects": 1,
            "max_team_seats": 4,
            "max_ai_boq_per_month": 5,
            "multi_client_portal": False,
            "whatsapp_auto_dispatch": False,
            "white_label_portal": False,
        },
        "features": [
            "Dedicated Single-Client Portal view",
            "1 active interior project & unlimited RFQs",
            "Copy-paste & Excel BOQ validation",
            "Quote comparison & split-line vendor selection",
        ],
    },
    "multi_studio": {
        "id": "multi_studio",
        "name": "Multi-Client Studio",
        "portal_mode": "multi_client",
        "price_monthly_inr": 8999,
        "price_monthly_usd": 109,
        "tagline": "Built for interior studios managing parallel client projects.",
        "recommended": True,
        "limits": {
            "max_active_projects": 25,
            "max_team_seats": 20,
            "max_ai_boq_per_month": 100,
            "multi_client_portal": True,
            "whatsapp_auto_dispatch": True,
            "white_label_portal": True,
        },
        "features": [
            "Both Multi-Client Agency & Single-Client Portal links",
            "Up to 25 concurrent client projects",
            "AI BOQ extraction from PDFs, briefs & CSVs",
            "One-click Email & WhatsApp RFQ Excel dispatch + auto-capture",
            "Cross-project item-wise Price History memory",
        ],
    },
    "enterprise_whitelabel": {
        "id": "enterprise_whitelabel",
        "name": "Enterprise Turnkey",
        "portal_mode": "multi_client",
        "price_monthly_inr": 24999,
        "price_monthly_usd": 299,
        "tagline": "Custom domain client portals, ERP webhooks & unlimited scale.",
        "limits": {
            "max_active_projects": 999,
            "max_team_seats": 200,
            "max_ai_boq_per_month": 9999,
            "multi_client_portal": True,
            "whatsapp_auto_dispatch": True,
            "white_label_portal": True,
        },
        "features": [
            "Unlimited projects, seats & AI BOQ extractions",
            "Custom domain white-label client portals",
            "PO software webhook & Tally/Zoho/SAP JSON export",
            "Dedicated onboarding & SLA support",
        ],
    },
}


def list_plans() -> List[Dict[str, Any]]:
    return list(PLANS.values())


def get_plan(plan_id: str) -> Dict[str, Any]:
    return PLANS.get(plan_id, PLANS["multi_studio"])
