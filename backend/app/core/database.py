import logging
import warnings

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo.errors import OperationFailure

from app.core.audit_retention_seed import seed_audit_retention_if_empty
from app.core.config import settings

logger = logging.getLogger(__name__)


def _expected_index_conflict(exc: OperationFailure) -> bool:
    """Cosmos DB / existing indexes: safe to ignore without spamming logs."""
    code = getattr(exc, "code", None)
    # 67 CannotCreateIndex (e.g. unique index while duplicates exist)
    # 85 IndexOptionsConflict (index name exists with different options)
    return code in (67, 85)


def _warn_index_failure(label: str, exc: OperationFailure) -> None:
    if _expected_index_conflict(exc):
        return
    logger.warning("Could not create %s: %s", label, exc)


class MongoConnection:
    """Singleton-ish holder for the Motor client and database handle."""

    client: AsyncIOMotorClient | None = None
    database: AsyncIOMotorDatabase | None = None


mongo = MongoConnection()


async def connect_to_mongo() -> None:
    warnings.filterwarnings(
        "ignore",
        message=r".*[Cc]osmosDB cluster.*",
        category=UserWarning,
    )
    mongo.client = AsyncIOMotorClient(settings.MONGO_URL)
    mongo.database = mongo.client[settings.DATABASE_NAME]

    # Best-effort unique index on email. Tolerate a pre-existing index with
    # different options (common when the same DB has been used by prior setups,
    # e.g. Cosmos DB collections). Uniqueness is still enforced by the
    # application via an explicit pre-check + write.
    try:
        await mongo.database["users"].create_index("email", unique=True)
        await mongo.database["users"].create_index([("company_id", 1), ("role", 1)])
        await mongo.database["users"].create_index([("department_id", 1), ("role", 1)])
        await mongo.database["users"].create_index("role")
        await mongo.database["users"].create_index("access_scope")
        await mongo.database["users"].create_index("allowed_department_ids")
        await mongo.database["users"].create_index([("company_id", 1), ("department_id", 1)])
    except OperationFailure as exc:
        _warn_index_failure("users.email unique index", exc)

    try:
        await mongo.database["transactions"].create_index("txn_id", unique=True)
    except OperationFailure as exc:
        _warn_index_failure("transactions.txn_id unique index", exc)

    try:
        await mongo.database["transactions"].create_index([("created_at", -1)])
    except OperationFailure as exc:
        _warn_index_failure("transactions.created_at index", exc)

    try:
        await mongo.database["transaction_documents"].create_index([("transaction_id", 1), ("uploaded_at", -1)])
    except OperationFailure as exc:
        _warn_index_failure("transaction_documents compound index", exc)

    try:
        await mongo.database["documents"].create_index([("company_id", 1), ("department_id", 1), ("uploaded_at", -1)])
        await mongo.database["documents"].create_index([("document_type_id", 1)])
        await mongo.database["documents"].create_index([("legacy_procurement_document_id", 1)])
        await mongo.database["documents"].create_index([("latest_version_id", 1)])
    except OperationFailure as exc:
        _warn_index_failure("enterprise documents index", exc)

    try:
        await mongo.database["document_versions"].create_index(
            [("document_id", 1), ("version_number", -1)],
            unique=True,
        )
        await mongo.database["document_versions"].create_index([("document_id", 1), ("created_at", -1)])
    except OperationFailure as exc:
        _warn_index_failure("document_versions indexes", exc)

    try:
        from app.services.document_version_service import DocumentVersionService

        migrated = await DocumentVersionService(mongo.database).migrate_all_legacy_documents()
        if migrated:
            logger.info("Migrated %s legacy documents to document_versions v1", migrated)
    except Exception as exc:
        logger.warning("document_versions migration skipped: %s", exc)

    # Document shares (enterprise governance visibility + audit)
    try:
        await mongo.database["document_shares"].create_index([("document_id", 1), ("permission", 1), ("expires_at", 1)])
        await mongo.database["document_shares"].create_index([("shared_with_user_id", 1), ("permission", 1), ("expires_at", 1)])
        await mongo.database["document_shares"].create_index([("shared_with_department_id", 1), ("permission", 1), ("expires_at", 1)])
    except OperationFailure as exc:
        _warn_index_failure("document_shares indexes", exc)

    for coll, keys in (
        ("departments", [("company_id", 1), ("name", 1)]),
        ("document_categories", [("company_id", 1), ("department_id", 1), ("name", 1)]),
        ("document_types", [("company_id", 1), ("department_id", 1), ("category_id", 1), ("name", 1)]),
        ("document_types", [("company_id", 1), ("code", 1)]),
        ("access_rules", [("company_id", 1), ("role", 1)]),
    ):
        try:
            await mongo.database[coll].create_index(list(keys))
        except OperationFailure as exc:
            _warn_index_failure(f"index on {coll}", exc)

    try:
        from app.services.dms_bootstrap_service import run_platform_bootstrap

        await run_platform_bootstrap(mongo.database)
    except Exception as exc:
        logger.warning("DMS platform bootstrap skipped: %s", exc)

    try:
        await mongo.database["companies"].create_index("company_code", unique=True)
    except OperationFailure as exc:
        _warn_index_failure("companies.company_code unique index", exc)

    try:
        await mongo.database["procurement_transactions"].create_index("transaction_id", unique=True)
    except OperationFailure as exc:
        _warn_index_failure("procurement_transactions.transaction_id unique index", exc)

    try:
        await mongo.database["procurement_documents"].create_index(
            [("transaction_ref", 1), ("uploaded_at", -1)]
        )
    except OperationFailure as exc:
        _warn_index_failure("procurement_documents compound index", exc)

    try:
        await mongo.database["procurement_audit_log"].create_index([("timestamp", -1)])
    except OperationFailure as exc:
        _warn_index_failure("procurement_audit_log index", exc)

    for spec in (
        ("workflow_templates", [("is_active", 1), ("created_at", -1)]),
        ("workflow_instances", [("transaction_id", 1), ("status", 1), ("started_at", -1)]),
        ("workflow_tasks", [("workflow_instance_id", 1), ("status", 1), ("assigned_to", 1)]),
        ("notifications", [("user_id", 1), ("created_at", -1)]),
    ):
        coll, keys = spec
        try:
            await mongo.database[coll].create_index(list(keys))
        except OperationFailure as exc:
            _warn_index_failure(f"index on {coll}", exc)

    for spec in (
        ("audit_logs", [("timestamp", -1)]),
        ("audit_logs", [("created_at", -1)]),
        ("audit_logs", [("event_type", 1), ("timestamp", -1)]),
        ("audit_logs", [("event_category", 1), ("timestamp", -1)]),
        ("audit_logs", [("company_id", 1), ("timestamp", -1)]),
        ("audit_logs", [("department_id", 1), ("timestamp", -1)]),
        ("audit_logs", [("document_id", 1), ("timestamp", -1)]),
        ("audit_logs", [("transaction_id", 1), ("timestamp", -1)]),
        ("audit_logs", [("performed_by.user_id", 1), ("timestamp", -1)]),
        ("workflow_instances", [("company_id", 1), ("department_id", 1)]),
        ("retention_policies", [("is_active", 1)]),
        ("archived_documents", [("transaction_id", 1), ("archived_at", -1)]),
    ):
        coll, keys = spec
        try:
            await mongo.database[coll].create_index(list(keys))
        except OperationFailure as exc:
            _warn_index_failure(f"index on {coll}", exc)

    try:
        from app.core.enterprise_seed import seed_enterprise_hierarchy

        await seed_enterprise_hierarchy(mongo.database)
    except Exception as exc:
        logger.warning("Enterprise hierarchy seed skipped: %s", exc)

    if settings.AUDIT_RETENTION_SEED:
        try:
            await seed_audit_retention_if_empty(mongo.database)
        except Exception as exc:
            logger.warning("Audit/retention seed skipped: %s", exc)


async def close_mongo_connection() -> None:
    if mongo.client is not None:
        mongo.client.close()
        mongo.client = None
        mongo.database = None


def get_database() -> AsyncIOMotorDatabase:
    if mongo.database is None:
        raise RuntimeError("MongoDB connection not initialized. Call connect_to_mongo() first.")
    return mongo.database
