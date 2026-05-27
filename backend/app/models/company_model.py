from datetime import datetime, timezone


def build_company_document(
    *,
    company_name: str,
    company_code: str,
    company_domain: str = "",
) -> dict:
    now = datetime.now(timezone.utc)
    return {
        "company_name": company_name.strip(),
        "company_code": company_code.strip().upper(),
        "company_domain": (company_domain or "").strip().lower(),
        "is_active": True,
        "created_at": now,
        "updated_at": now,
    }


def serialize_company(doc: dict, *, employee_count: int | None = None) -> dict:
    """JSON-safe company; tolerates partial docs (legacy / Cosmos aggregation quirks)."""
    out = {
        "id": str(doc.get("_id", "")),
        "company_name": doc.get("company_name") or "—",
        "company_code": doc.get("company_code") or "—",
        "company_domain": doc.get("company_domain") or "",
        "is_active": doc.get("is_active", True),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }
    if employee_count is not None:
        out["employee_count"] = employee_count
    return out
