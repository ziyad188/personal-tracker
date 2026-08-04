import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.transactions.models import WorkflowTransactionType
from app.transactions.schemas import (
    ExpenseCreate,
    IncomeCreate,
    MoneyTransactionRead,
    RefundCreate,
    TransactionListResponse,
    TransferCreate,
)
from app.transactions.service import TransactionWorkflowService

router = APIRouter()


@router.post("/income", response_model=ApiResponse[MoneyTransactionRead])
async def create_income(
    payload: IncomeCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MoneyTransactionRead]:
    transaction = await TransactionWorkflowService(db).create_income(user=user, payload=payload)
    return ok(transaction)


@router.post("/expense", response_model=ApiResponse[MoneyTransactionRead])
async def create_expense(
    payload: ExpenseCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MoneyTransactionRead]:
    transaction = await TransactionWorkflowService(db).create_expense(user=user, payload=payload)
    return ok(transaction)


@router.post("/transfer", response_model=ApiResponse[MoneyTransactionRead])
async def create_transfer(
    payload: TransferCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MoneyTransactionRead]:
    transaction = await TransactionWorkflowService(db).create_transfer(user=user, payload=payload)
    return ok(transaction)


@router.post("/refund", response_model=ApiResponse[MoneyTransactionRead])
async def create_refund(
    payload: RefundCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MoneyTransactionRead]:
    transaction = await TransactionWorkflowService(db).create_refund(user=user, payload=payload)
    return ok(transaction)


@router.get("", response_model=ApiResponse[TransactionListResponse])
async def list_transactions(
    transaction_type: WorkflowTransactionType | None = Query(default=None),
    category_id: uuid.UUID | None = Query(default=None),
    search: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[TransactionListResponse]:
    transactions = await TransactionWorkflowService(db).list_transactions(
        user=user,
        transaction_type=transaction_type,
        category_id=category_id,
        search=search,
    )
    return ok(transactions)


@router.get("/{transaction_id}", response_model=ApiResponse[MoneyTransactionRead])
async def get_transaction(
    transaction_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MoneyTransactionRead]:
    transaction = await TransactionWorkflowService(db).get_transaction(
        user=user,
        transaction_id=transaction_id,
    )
    return ok(transaction)


@router.post("/{transaction_id}/reverse", response_model=ApiResponse[MoneyTransactionRead])
async def reverse_transaction(
    transaction_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MoneyTransactionRead]:
    transaction = await TransactionWorkflowService(db).reverse_transaction(
        user=user,
        transaction_id=transaction_id,
    )
    return ok(transaction)
