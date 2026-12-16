import base64
import json
import os
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional

from boq_engine import ai_draft_boq_from_file, validate_rows


def send_rfq_email(
    to_email: str,
    vendor_name: str,
    rfq_code: str,
    rfq_title: str,
    due_date: str,
    excel_bytes: bytes,
) -> Dict[str, Any]:
    """
    Production email adapter using Resend API when RESEND_API_KEY is configured.
    Falls back cleanly to client-side mailto + download mode when key is unset.
    """
    api_key = os.environ.get("RESEND_API_KEY", "").strip()
    from_email = os.environ.get("ATELIER_FROM_EMAIL", "rfq@ateliermeridian.in")

    if not api_key:
        return {
            "delivered": False,
            "mode": "client_compose_fallback",
            "detail": "RESEND_API_KEY not set; client should trigger mailto + .xlsx attachment.",
        }

    payload = {
        "from": from_email,
        "to": [to_email],
        "reply_to": f"rfq+{rfq_code}@{from_email.split('@')[-1]}",
        "subject": f"[{rfq_code}] Request for Quotation — {rfq_title}",
        "html": (
            f"<p>Hello {vendor_name},</p>"
            f"<p>Please find attached the RFQ Excel workbook (<strong>{rfq_code}.xlsx</strong>) for <strong>{rfq_title}</strong>.</p>"
            f"<p><strong>Due date:</strong> {due_date}</p>"
            "<p>Fill in your Unit Rates, Lead Time, and Remarks in the shaded columns and reply directly to this email with the filled workbook.</p>"
        ),
        "attachments": [
            {
                "filename": f"{rfq_code}.xlsx",
                "content": base64.b64encode(excel_bytes).decode("ascii"),
            }
        ],
    }

    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return {"delivered": True, "mode": "resend_api", "provider_id": data.get("id")}


def send_rfq_whatsapp(
    to_phone: str,
    vendor_name: str,
    rfq_code: str,
    rfq_title: str,
    due_date: str,
    download_url: str = "",
) -> Dict[str, Any]:
    """
    Production WhatsApp Business Cloud API adapter when WHATSAPP_TOKEN & WHATSAPP_PHONE_ID are configured.
    Falls back cleanly to wa.me deep link when unset.
    """
    token = os.environ.get("WHATSAPP_TOKEN", "").strip()
    phone_id = os.environ.get("WHATSAPP_PHONE_ID", "").strip()

    if not token or not phone_id or not to_phone:
        return {
            "delivered": False,
            "mode": "client_wa_me_fallback",
            "detail": "WHATSAPP_TOKEN / WHATSAPP_PHONE_ID not configured; client opens wa.me compose.",
        }

    msg_text = (
        f"Hello {vendor_name},\n"
        f"RFQ Code: {rfq_code}\n"
        f"Title: {rfq_title}\n"
        f"Due Date: {due_date}\n"
        + (f"Excel Sheet: {download_url}\n" if download_url else "")
        + "Please fill the Unit Rate columns in the attached RFQ Excel and reply here."
    )

    payload = {
        "messaging_product": "whatsapp",
        "to": to_phone.lstrip("+"),
        "type": "text",
        "text": {"body": msg_text},
    }

    req = urllib.request.Request(
        f"https://graph.facebook.com/v20.0/{phone_id}/messages",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return {"delivered": True, "mode": "whatsapp_cloud_api", "response": data}


def gemini_extract_boq(filename: str, content_bytes: bytes) -> Dict[str, Any]:
    """
    Uses Gemini API when GEMINI_API_KEY is set for PDF/image/unstructured BOQ extraction,
    and falls back to deterministic Python parser otherwise.
    """
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        validated, errors = ai_draft_boq_from_file(filename, content_bytes)
        return {"engine": "local_parser", "validated": validated, "errors": errors}

    # Multimodal Gemini API call (works for PDF, TXT, CSV, PNG, JPG)
    mime = "text/plain"
    low = filename.lower()
    if low.endswith(".pdf"):
        mime = "application/pdf"
    elif low.endswith(".png"):
        mime = "image/png"
    elif low.endswith(".jpg") or low.endswith(".jpeg"):
        mime = "image/jpeg"

    prompt = (
        "Extract all interior BOQ line items from this document. Return strict JSON array of objects with keys: "
        "item_code, description, specification, quantity (number or null), unit (Sq.ft, R.ft, Nos, Set, Sq.m, Lot), package_name."
    )
    body = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": mime, "data": base64.b64encode(content_bytes).decode("ascii")}},
                ]
            }
        ],
        "generationConfig": {"responseMimeType": "application/json"},
    }
    try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
        req = urllib.request.Request(
            url,
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
            txt = raw["candidates"][0]["content"]["parts"][0]["text"]
            parsed_rows: List[Dict[str, Any]] = json.loads(txt)
            validated, errors = validate_rows(parsed_rows)
            return {"engine": "gemini_multimodal", "validated": validated, "errors": errors}
    except Exception:
        validated, errors = ai_draft_boq_from_file(filename, content_bytes)
        return {"engine": "local_parser_fallback", "validated": validated, "errors": errors}


def send_password_reset_email(to_email: str, user_name: str, reset_code: str) -> Dict[str, Any]:
    api_key = os.environ.get("RESEND_API_KEY", "").strip()
    from_email = os.environ.get("ATELIER_FROM_EMAIL", "auth@ateliermeridian.in")
    if not api_key:
        return {"delivered": False, "mode": "preview_code"}

    payload = {
        "from": from_email,
        "to": [to_email],
        "subject": f"Reset your Atelier RFQ password — Code {reset_code}",
        "html": (
            f"<p>Hello {user_name},</p>"
            f"<p>Use this 6-digit verification code to reset your Atelier RFQ password:</p>"
            f"<h2 style='letter-spacing:4px'>{reset_code}</h2>"
            "<p>This code expires in 15 minutes.</p>"
        ),
    }
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return {"delivered": True, "mode": "resend_api", "provider_id": data.get("id")}


def verify_google_id_token(id_token: str) -> Dict[str, Any]:
    """Verify a Google Identity Services JWT against Google's tokeninfo endpoint."""
    url = f"https://oauth2.googleapis.com/tokeninfo?id_token={urllib.parse.quote(id_token)}" if hasattr(urllib, "parse") else f"https://oauth2.googleapis.com/tokeninfo?id_token={id_token}"
    req = urllib.request.Request(url, method="GET")
    with urllib.request.urlopen(req, timeout=10) as resp:
        info = json.loads(resp.read().decode("utf-8"))
    if not info.get("email"):
        raise ValueError("Google token did not contain an email address.")
    expected_aud = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    if expected_aud and info.get("aud") != expected_aud:
        raise ValueError("Google token audience mismatch.")
    return {"email": info["email"], "name": info.get("name") or info["email"].split("@")[0]}


def create_payment_checkout(
    org_name: str,
    admin_email: str,
    plan: Dict[str, Any],
    currency: str,
    provider: str,
    payment_id: str,
    success_url: str = "",
) -> Dict[str, Any]:
    """
    Creates a live Stripe Checkout Session or Razorpay Payment Link when credentials are configured.
    Falls back cleanly to instant test checkout / Studio UPI payment verification when keys are unset.
    """
    upi_id = os.environ.get("ATELIER_UPI_ID", "atelier.rfq@okaxis").strip()
    upi_name = os.environ.get("ATELIER_UPI_NAME", "Atelier Procurement").strip()
    amt_inr = int(plan["price_monthly_inr"])
    amt_usd = int(plan["price_monthly_usd"])

    if provider == "stripe":
        stripe_key = os.environ.get("STRIPE_SECRET_KEY", "").strip()
        if stripe_key:
            unit_amount = (amt_usd * 100) if currency.upper() == "USD" else (amt_inr * 100)
            form = urllib.parse.urlencode(
                {
                    "mode": "payment",
                    "customer_email": admin_email,
                    "client_reference_id": payment_id,
                    "success_url": success_url or "https://adarsh-tripathi7.github.io/Atelier/?payment=success",
                    "cancel_url": success_url or "https://adarsh-tripathi7.github.io/Atelier/?payment=cancel",
                    "line_items[0][price_data][currency]": currency.lower(),
                    "line_items[0][price_data][product_data][name]": f"Atelier RFQ — {plan['name']} ({org_name})",
                    "line_items[0][price_data][unit_amount]": str(unit_amount),
                    "line_items[0][quantity]": "1",
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                "https://api.stripe.com/v1/checkout/sessions",
                data=form,
                headers={"Authorization": f"Bearer {stripe_key}"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return {
                    "mode": "stripe_live",
                    "checkout_url": data.get("url", ""),
                    "gateway_ref": data.get("id", ""),
                    "upi_id": upi_id,
                }

    if provider == "razorpay":
        rz_key = os.environ.get("RAZORPAY_KEY_ID", "").strip()
        rz_secret = os.environ.get("RAZORPAY_KEY_SECRET", "").strip()
        if rz_key and rz_secret:
            auth = base64.b64encode(f"{rz_key}:{rz_secret}".encode("utf-8")).decode("ascii")
            payload = {
                "amount": amt_inr * 100,
                "currency": "INR",
                "description": f"Atelier RFQ — {plan['name']} ({org_name})",
                "reference_id": payment_id,
                "customer": {"name": org_name, "email": admin_email},
                "callback_url": success_url or "https://adarsh-tripathi7.github.io/Atelier/?payment=success",
            }
            req = urllib.request.Request(
                "https://api.razorpay.com/v1/payment_links",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Authorization": f"Basic {auth}", "Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return {
                    "mode": "razorpay_live",
                    "checkout_url": data.get("short_url", ""),
                    "gateway_ref": data.get("id", ""),
                    "upi_id": upi_id,
                }

    # Test / Direct UPI fallback
    upi_uri = (
        f"upi://pay?pa={urllib.parse.quote(upi_id)}&pn={urllib.parse.quote(upi_name)}"
        f"&am={amt_inr}&cu=INR&tn={urllib.parse.quote(payment_id)}"
    )
    return {
        "mode": "gateway_test_or_upi",
        "checkout_url": "",
        "gateway_ref": f"CHK-{payment_id[-6:].upper()}",
        "upi_id": upi_id,
        "upi_uri": upi_uri,
    }
