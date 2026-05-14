"""Seed sample transactions and placeholder PDFs. Run from repo: `python scripts/seed_dms.py` inside `backend/`."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from bson import ObjectId  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.models.document_model import build_document_document  # noqa: E402
from app.models.transaction_model import build_transaction_document  # noqa: E402
from motor.motor_asyncio import AsyncIOMotorClient  # noqa: E402

MINIMAL_PDF = b"""%PDF-1.1
1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj
2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj
3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>endobj
trailer<< /Size 4 /Root 1 0 R >>
%%EOF
"""


async def main() -> None:
    client = AsyncIOMotorClient(settings.MONGO_URL)
    db = client[settings.DATABASE_NAME]
    upload_root = settings.upload_root

    user = await db["users"].find_one({})
    if user is None:
        print("No users found. Sign up once in the app, then run this script again.")
        await client.close()
        return

    user_id = str(user["_id"])

    samples = [
        {
            "txn_id": "TXN-PO-001",
            "po_number": "PO-001",
            "wb_number": "WB-1001",
            "grn_number": "GRN-2001",
            "invoice_number": "INV-3001",
            "files": ["PO-001-summary.pdf", "INV-3001.pdf"],
        },
        {
            "txn_id": "TXN-PO-002",
            "po_number": "PO-002",
            "wb_number": "WB-1002",
            "grn_number": "GRN-2002",
            "invoice_number": "INV-3002",
            "files": ["GRN-2002.pdf"],
        },
        {
            "txn_id": "TXN-PO-003",
            "po_number": "PO-003",
            "wb_number": "WB-1003",
            "grn_number": "GRN-2003",
            "invoice_number": "INV-3003",
            "files": ["WB-1003-packlist.pdf", "INV-3003.pdf"],
        },
    ]

    for row in samples:
        existing = await db["transactions"].find_one({"txn_id": row["txn_id"]})
        if existing:
            print(f"Skip existing transaction {row['txn_id']}")
            continue

        txn_doc = build_transaction_document(
            txn_id=row["txn_id"],
            po_number=row["po_number"],
            wb_number=row["wb_number"],
            grn_number=row["grn_number"],
            invoice_number=row["invoice_number"],
            created_by=user_id,
        )
        ins = await db["transactions"].insert_one(txn_doc)
        tid = ins.inserted_id
        print(f"Created {row['txn_id']}")

        for fname in row["files"]:
            stored = f"{ObjectId()}.pdf"
            rel_path = f"{settings.UPLOAD_DIR}/{stored}".replace("\\", "/")
            dest = upload_root / stored
            dest.write_bytes(MINIMAL_PDF)

            ddoc = build_document_document(
                transaction_id=tid,
                file_name=stored,
                original_name=fname,
                file_type="pdf",
                mime_type="application/pdf",
                file_size=len(MINIMAL_PDF),
                file_path=rel_path,
                uploaded_by=user_id,
                ai_summary="Seeded sample document for Ultrion DMS.",
            )
            await db["transaction_documents"].insert_one(ddoc)
            print(f"  + {fname}")

    await client.close()
    print("Done.")


if __name__ == "__main__":
    asyncio.run(main())
