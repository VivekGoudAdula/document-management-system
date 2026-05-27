"""Idempotent demo tenant: ABC Finance with HR/Finance isolation."""

from __future__ import annotations

import logging

from bson import ObjectId

from app.core.security import hash_password
from app.models.company_model import build_company_document
from app.models.enterprise_document_model import (
    build_department_doc,
    build_document_category_doc,
    build_document_type_doc,
    build_repository_document_doc,
    normalize_metadata_schema,
)
from app.models.user_model import EnterpriseRole, build_user_document
from motor.motor_asyncio import AsyncIOMotorDatabase

logger = logging.getLogger(__name__)

DEMO_PASSWORD = "Ultrion@123"


async def seed_enterprise_hierarchy(db: AsyncIOMotorDatabase) -> None:
    users = db["users"]
    companies = db["companies"]

    if await users.find_one({"email": "ultrion.admin@ultrion.io"}):
        pass
    else:
        await users.insert_one(
            build_user_document(
                full_name="Ultrion Platform Owner",
                email="ultrion.admin@ultrion.io",
                hashed_password=hash_password(DEMO_PASSWORD),
                role=EnterpriseRole.SUPER_ADMIN.value,
            )
        )
        logger.info("Seeded super_admin ultrion.admin@ultrion.io")

    existing = await companies.find_one({"company_code": "ABCFIN"})
    if existing:
        return

    ins = await companies.insert_one(
        build_company_document(
            company_name="ABC Finance",
            company_code="ABCFIN",
            company_domain="abcfinance.com",
        )
    )
    cid = ins.inserted_id

    async def _dept(name: str, desc: str) -> ObjectId:
        row = build_department_doc(company_id=cid, name=name, description=desc, created_by="system")
        r = await db["departments"].insert_one(row)
        return r.inserted_id

    fin_id = await _dept("Finance", "Finance operations")
    hr_id = await _dept("HR", "Human Resources")

    async def _user(
        *,
        email: str,
        name: str,
        role: str,
        dept_id: ObjectId | None,
        dept_name: str,
    ) -> ObjectId:
        doc = build_user_document(
            full_name=name,
            email=email,
            hashed_password=hash_password(DEMO_PASSWORD),
            role=role,
            company_id=cid,
            department_id=dept_id,
            department=dept_name,
            created_by="system",
        )
        r = await users.insert_one(doc)
        return r.inserted_id

    await _user(
        email="admin@abcfinance.com",
        name="ABC Company Admin",
        role=EnterpriseRole.COMPANY_ADMIN.value,
        dept_id=None,
        dept_name="",
    )
    fin_poc = await _user(
        email="finance.head@abcfinance.com",
        name="Finance Department POC",
        role=EnterpriseRole.DEPARTMENT_POC.value,
        dept_id=fin_id,
        dept_name="Finance",
    )
    hr_poc = await _user(
        email="hr.head@abcfinance.com",
        name="HR Department POC",
        role=EnterpriseRole.DEPARTMENT_POC.value,
        dept_id=hr_id,
        dept_name="HR",
    )
    fin_emp = await _user(
        email="finance.emp@abcfinance.com",
        name="Finance Employee",
        role=EnterpriseRole.EMPLOYEE.value,
        dept_id=fin_id,
        dept_name="Finance",
    )
    hr_emp = await _user(
        email="hr.emp@abcfinance.com",
        name="HR Employee",
        role=EnterpriseRole.EMPLOYEE.value,
        dept_id=hr_id,
        dept_name="HR",
    )

    await db["departments"].update_one({"_id": fin_id}, {"$set": {"poc_user_id": fin_poc}})
    await db["departments"].update_one({"_id": hr_id}, {"$set": {"poc_user_id": hr_poc}})

    categories = db["document_categories"]
    types = db["document_types"]
    documents = db["documents"]

    for did, dname, cat_name, type_name, code in (
        (fin_id, "Finance", "Finance Records", "Finance Memo", "FMEMO"),
        (hr_id, "HR", "HR Records", "HR Policy", "HPOL"),
    ):
        cins = await categories.insert_one(
            build_document_category_doc(
                company_id=cid,
                department_id=did,
                name=cat_name,
                description=f"{cat_name} for {dname}",
            )
        )
        tins = await types.insert_one(
            build_document_type_doc(
                company_id=cid,
                department_id=did,
                category_id=cins.inserted_id,
                name=type_name,
                code=code,
                description=type_name,
                allowed_extensions=["pdf", "docx"],
                workflow_template_id=None,
                retention_policy_id=None,
                metadata_schema=normalize_metadata_schema(
                    [{"field_name": "reference", "field_type": "text", "required": False}]
                ),
            )
        )
        uploader = fin_emp if dname == "Finance" else hr_emp
        await documents.insert_one(
            build_repository_document_doc(
                company_id=cid,
                department_id=did,
                category_id=cins.inserted_id,
                document_type_id=tins.inserted_id,
                title=f"{dname} confidential sample",
                description=f"Demo document for {dname} department isolation",
                metadata_values={"reference": f"{code}-001"},
                file_name="sample.pdf",
                original_name=f"{dname.lower()}_sample.pdf",
                file_path="repository/demo-placeholder.pdf",
                file_size=0,
                mime_type="application/pdf",
                uploaded_by=uploader,
            )
        )

    logger.info("Seeded ABC Finance enterprise hierarchy (ABCFIN)")
