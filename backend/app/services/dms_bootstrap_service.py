"""Platform bootstrap: default org configuration, demo tenants, procurement → repository migration."""

from __future__ import annotations

import logging
from typing import Any

from bson import ObjectId

from app.models.enterprise_document_model import (
    build_department_doc,
    build_document_category_doc,
    build_document_type_doc,
    build_repository_document_doc,
    build_access_rule_doc,
    normalize_metadata_schema,
)
from app.models.procurement_model import PROCUREMENT_DOC_TYPES
from motor.motor_asyncio import AsyncIOMotorDatabase

logger = logging.getLogger(__name__)


def _procurement_metadata_for_type(dt: str, txn: dict[str, Any]) -> dict[str, Any]:
    dtu = (dt or "PO").upper()
    base = {
        "vendor_name": txn.get("vendor_name") or "",
        "po_number": txn.get("po_number") or "",
        "invoice_number": txn.get("invoice_number") or "",
        "grn_number": txn.get("grn_number") or "",
        "wb_number": txn.get("wb_number") or "",
        "public_transaction_id": txn.get("transaction_id") or "",
    }
    if dtu == "INV":
        return {**base, "invoice_number": txn.get("invoice_number") or ""}
    return base


async def _ensure_procurement_template(
    db: AsyncIOMotorDatabase,
    *,
    company_id: ObjectId,
    created_by: str,
) -> tuple[ObjectId, ObjectId, dict[str, ObjectId]]:
    """Returns (department_id, purchase_category_id, type_ids_by_code)."""
    departments = db["departments"]
    categories = db["document_categories"]
    types = db["document_types"]

    dept = await departments.find_one({"company_id": company_id, "name": "Procurement"})
    if dept is None:
        ins = await departments.insert_one(
            build_department_doc(
                company_id=company_id,
                name="Procurement",
                description="Default procurement operations department",
                created_by=created_by,
            )
        )
        dept = await departments.find_one({"_id": ins.inserted_id})
    dept_id = dept["_id"]

    cat_purchase = await categories.find_one({"company_id": company_id, "department_id": dept_id, "name": "Purchase Docs"})
    if cat_purchase is None:
        ins = await categories.insert_one(
            build_document_category_doc(
                company_id=company_id,
                department_id=dept_id,
                name="Purchase Docs",
                description="Purchase orders, goods receipt, waybills",
            )
        )
        cat_purchase = await categories.find_one({"_id": ins.inserted_id})
    cat_purchase_id = cat_purchase["_id"]

    await categories.find_one({"company_id": company_id, "department_id": dept_id, "name": "Vendor Docs"})
    cat_vendor = await categories.find_one({"company_id": company_id, "department_id": dept_id, "name": "Vendor Docs"})
    if cat_vendor is None:
        await categories.insert_one(
            build_document_category_doc(
                company_id=company_id,
                department_id=dept_id,
                name="Vendor Docs",
                description="Vendor correspondence and contracts",
            )
        )

    type_map: dict[str, ObjectId] = {}
    for code, title, fields in (
        ("PO", "Purchase Order", [{"field_name": "po_number", "field_type": "text", "required": False}]),
        ("GRN", "Goods Receipt Note", [{"field_name": "grn_number", "field_type": "text", "required": False}]),
        ("WB", "Waybill", [{"field_name": "wb_number", "field_type": "text", "required": False}]),
        ("INV", "Invoice", [{"field_name": "invoice_number", "field_type": "text", "required": False}]),
    ):
        existing = await types.find_one({"company_id": company_id, "code": code})
        if existing:
            type_map[code] = existing["_id"]
            continue
        ins = await types.insert_one(
            build_document_type_doc(
                company_id=company_id,
                department_id=dept_id,
                category_id=cat_purchase_id,
                name=title,
                code=code,
                description=f"Migrated default type {code}",
                allowed_extensions=["pdf", "docx", "xlsx", "png", "jpg"],
                workflow_template_id=None,
                retention_policy_id=None,
                metadata_schema=normalize_metadata_schema(
                    fields
                    + [
                        {"field_name": "vendor_name", "field_type": "text", "required": False},
                        {"field_name": "public_transaction_id", "field_type": "text", "required": False},
                    ]
                ),
            )
        )
        type_map[code] = ins.inserted_id

    rules = db["access_rules"]
    if await rules.count_documents({"company_id": company_id, "role": "employee", "department_id": {"$exists": False}}) == 0:
        await rules.insert_one(
            build_access_rule_doc(
                company_id=company_id,
                department_id=None,
                role="employee",
                permissions={"view": True, "upload": True, "edit": False, "delete": False, "approve": False},
                created_by=created_by,
            )
        )

    return dept_id, cat_purchase_id, type_map


async def _seed_demo_company(
    db: AsyncIOMotorDatabase,
    *,
    company_name: str,
    company_code: str,
    departments_spec: list[tuple[str, list[tuple[str, list[tuple[str, str, list[dict]]]]]]],
    created_by: str,
) -> ObjectId | None:
    from app.models.company_model import build_company_document

    companies = db["companies"]
    existing = await companies.find_one({"company_code": company_code})
    if existing:
        return existing.get("_id")
    ins = await companies.insert_one(
        build_company_document(company_name=company_name, company_code=company_code)
    )
    cid = ins.inserted_id
    departments = db["departments"]
    categories = db["document_categories"]
    types = db["document_types"]
    for dept_name, cats in departments_spec:
        dins = await departments.insert_one(
            build_department_doc(company_id=cid, name=dept_name, description=f"{dept_name} department", created_by=created_by)
        )
        did = dins.inserted_id
        for cat_name, type_rows in cats:
            cins = await categories.insert_one(
                build_document_category_doc(
                    company_id=cid,
                    department_id=did,
                    name=cat_name,
                    description=f"{cat_name} ({dept_name})",
                )
            )
            cat_id = cins.inserted_id
            for tname, tcode, schema in type_rows:
                await types.insert_one(
                    build_document_type_doc(
                        company_id=cid,
                        department_id=did,
                        category_id=cat_id,
                        name=tname,
                        code=tcode,
                        description=tname,
                        allowed_extensions=["pdf", "docx"],
                        workflow_template_id=None,
                        retention_policy_id=None,
                        metadata_schema=normalize_metadata_schema(schema),
                    )
                )
    return cid


async def migrate_procurement_documents(db: AsyncIOMotorDatabase) -> int:
    """Copy procurement_documents rows into enterprise `documents` once per legacy row."""
    pdocs = db["procurement_documents"]
    ptx = db["procurement_transactions"]
    documents = db["documents"]
    migrated = 0
    async for pd in pdocs.find({"status": "active"}):
        if await documents.find_one({"legacy_procurement_document_id": pd["_id"]}):
            continue
        txn = await ptx.find_one({"_id": pd.get("transaction_ref")})
        if txn is None:
            continue
        cid = txn.get("company_id")
        if cid is None:
            cb = txn.get("created_by")
            if cb is not None:
                u = await db["users"].find_one({"_id": cb})
                if u and u.get("company_id"):
                    cid = u["company_id"]
        if cid is None:
            continue
        admin = await db["users"].find_one({"role": "super_admin"}, sort=[("_id", 1)])
        if admin is None:
            admin = await db["users"].find_one({"role": "admin"}, sort=[("_id", 1)])
        created_by = str(admin["_id"]) if admin else "system"
        dept_id, _cat_id, type_map = await _ensure_procurement_template(db, company_id=cid, created_by=created_by)
        dt = (pd.get("document_type") or "PO").upper()
        if dt not in PROCUREMENT_DOC_TYPES:
            dt = "PO"
        tid = type_map.get(dt) or type_map.get("PO")
        if tid is None:
            continue
        cat_row = await db["document_categories"].find_one(
            {"company_id": cid, "department_id": dept_id, "name": "Purchase Docs"}
        )
        cat_id = cat_row["_id"] if cat_row else _cat_id
        meta = _procurement_metadata_for_type(dt, txn)
        title = f"{dt} — {txn.get('vendor_name') or pd.get('original_name')}"
        doc = build_repository_document_doc(
            company_id=cid,
            department_id=dept_id,
            category_id=cat_id,
            document_type_id=tid,
            title=title,
            description="Migrated from procurement repository",
            metadata_values=meta,
            file_name=pd.get("file_name") or "",
            original_name=pd.get("original_name") or "",
            file_path=pd.get("file_path") or "",
            file_size=int(pd.get("file_size") or 0),
            mime_type=pd.get("mime_type") or "application/octet-stream",
            uploaded_by=pd.get("uploaded_by") or txn.get("created_by"),
            version=int(pd.get("version") or 1),
            status="active",
            workflow_status="none",
            legacy_procurement_document_id=pd["_id"],
            legacy_procurement_transaction_id=txn.get("_id"),
        )
        doc["uploaded_at"] = pd.get("uploaded_at")
        doc["created_at"] = pd.get("uploaded_at")
        await documents.insert_one(doc)
        migrated += 1
    if migrated:
        logger.info("Migrated %s procurement_documents into enterprise documents", migrated)
    return migrated


async def run_platform_bootstrap(db: AsyncIOMotorDatabase) -> None:
    from app.core.collection_migration import ensure_legacy_transaction_documents_collection

    await ensure_legacy_transaction_documents_collection(db)

    admin = await db["users"].find_one({"role": "super_admin"}, sort=[("_id", 1)])
    if admin is None:
        admin = await db["users"].find_one({"role": "admin"}, sort=[("_id", 1)])
    created_by = str(admin["_id"]) if admin else "system"

    async for co in db["companies"].find({"is_active": True}):
        await _ensure_procurement_template(db, company_id=co["_id"], created_by=created_by)

    await _seed_demo_company(
        db,
        company_name="Apex Finance Holdings",
        company_code="FIN",
        departments_spec=[
            (
                "Finance",
                [
                    (
                        "Tax Documents",
                        [
                            ("GST Filing", "GST", [{"field_name": "gst_number", "field_type": "text", "required": True}, {"field_name": "filing_year", "field_type": "number", "required": True}]),
                            ("Audit Report", "AUD", [{"field_name": "audit_period", "field_type": "text", "required": False}]),
                        ],
                    ),
                    ("Audit Documents", [("Balance Sheet", "BS", [{"field_name": "period", "field_type": "text", "required": True}])]),
                ],
            )
        ],
        created_by=created_by,
    )
    await _seed_demo_company(
        db,
        company_name="Northwind People Services",
        company_code="HRX",
        departments_spec=[
            (
                "HR",
                [
                    (
                        "Employee Documents",
                        [("Employee Record", "EMPREC", [{"field_name": "employee_id", "field_type": "text", "required": True}])],
                    ),
                    (
                        "Payroll Documents",
                        [("Payroll Run", "PAY", [{"field_name": "pay_period", "field_type": "text", "required": True}])],
                    ),
                ],
            )
        ],
        created_by=created_by,
    )
    await _seed_demo_company(
        db,
        company_name="Helix Healthcare Group",
        company_code="HLTH",
        departments_spec=[
            (
                "Clinical",
                [
                    (
                        "Patient Records",
                        [
                            ("Lab Report", "LAB", [{"field_name": "patient_ref", "field_type": "text", "required": True}]),
                            ("Insurance Claim", "INS", [{"field_name": "claim_id", "field_type": "text", "required": True}]),
                        ],
                    )
                ],
            )
        ],
        created_by=created_by,
    )

    try:
        await migrate_procurement_documents(db)
    except Exception as exc:
        logger.warning("Procurement migration skipped: %s", exc)
