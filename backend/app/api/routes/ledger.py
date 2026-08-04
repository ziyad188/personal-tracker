import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.ledger.models import TransactionStatus
from app.ledger.schemas import (
    AccountLedgerEntriesResponse,
    TransactionCreate,
    TransactionListResponse,
    TransactionRead,
)
from app.ledger.service import LedgerService

router = APIRouter()


@router.post("/transactions", response_model=ApiResponse[TransactionRead])
async def create_transaction(
    payload: TransactionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[TransactionRead]:
    transaction = await LedgerService(db).create_transaction(user=user, payload=payload)
    return ok(TransactionRead.model_validate(transaction))


@router.post("/transactions/{transaction_id}/post", response_model=ApiResponse[TransactionRead])
async def post_transaction(
    transaction_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[TransactionRead]:
    transaction = await LedgerService(db).post_transaction(user=user, transaction_id=transaction_id)
    return ok(TransactionRead.model_validate(transaction))


@router.post("/transactions/{transaction_id}/reverse", response_model=ApiResponse[TransactionRead])
async def reverse_transaction(
    transaction_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[TransactionRead]:
    transaction = await LedgerService(db).reverse_transaction(
        user=user,
        transaction_id=transaction_id,
    )
    return ok(TransactionRead.model_validate(transaction))


@router.get("/transactions", response_model=ApiResponse[TransactionListResponse])
async def list_transactions(
    account_id: uuid.UUID | None = Query(default=None),
    transaction_status: TransactionStatus | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[TransactionListResponse]:
    transactions = await LedgerService(db).list_transactions(
        user=user,
        account_id=account_id,
        transaction_status=transaction_status,
        limit=limit,
    )
    return ok(
        TransactionListResponse(
            transactions=[
                TransactionRead.model_validate(transaction) for transaction in transactions
            ]
        )
    )


@router.get("/transactions/{transaction_id}", response_model=ApiResponse[TransactionRead])
async def get_transaction(
    transaction_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[TransactionRead]:
    transaction = await LedgerService(db).get_transaction(user=user, transaction_id=transaction_id)
    return ok(TransactionRead.model_validate(transaction))


@router.get(
    "/accounts/{account_id}/entries",
    response_model=ApiResponse[AccountLedgerEntriesResponse],
)
async def get_account_entries(
    account_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[AccountLedgerEntriesResponse]:
    entries = await LedgerService(db).list_account_entries(user=user, account_id=account_id)
    return ok(entries)
