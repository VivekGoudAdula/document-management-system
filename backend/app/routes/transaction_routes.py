from fastapi import APIRouter, Depends, Query, status

from app.core.database import get_database
from app.core.dependencies import get_current_user
from app.models.user_model import serialize_user
from app.schemas.transaction_schema import (
    CreateTransactionRequest,
    CreateTransactionResponse,
    TransactionDetailResponse,
    TransactionListResponse,
    TransactionOut,
)
from app.services.transaction_service import TransactionService

router = APIRouter(prefix="/api/transactions", tags=["Transactions"])


def _service() -> TransactionService:
    return TransactionService(get_database())


@router.post(
    "",
    response_model=CreateTransactionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a transaction workspace",
)
async def create_transaction(
    payload: CreateTransactionRequest,
    current_user: dict = Depends(get_current_user),
):
    user = serialize_user(current_user)
    txn = await _service().create(payload, user["id"])
    return {"success": True, "transaction": txn}


@router.get(
    "",
    response_model=TransactionListResponse,
    summary="List transactions with document stats",
)
async def list_transactions(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: str | None = None,
    start_date: str | None = Query(None, description="YYYY-MM-DD"),
    end_date: str | None = Query(None, description="YYYY-MM-DD"),
    file_type: str | None = Query(None, description="Filter by attached document type"),
    current_user: dict = Depends(get_current_user),
):
    _ = current_user
    items, total = await _service().list_transactions(
        page=page,
        page_size=page_size,
        search=search,
        start_date=start_date,
        end_date=end_date,
        file_type=file_type,
    )
    return {
        "success": True,
        "items": [TransactionOut.model_validate(i) for i in items],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.get(
    "/{transaction_id}",
    response_model=TransactionDetailResponse,
    summary="Get transaction and attached documents",
)
async def get_transaction(
    transaction_id: str,
    current_user: dict = Depends(get_current_user),
):
    _ = current_user
    txn, docs = await _service().get_by_id(transaction_id)
    return {"success": True, "transaction": txn, "documents": docs}
