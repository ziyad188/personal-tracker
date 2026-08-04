import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.shared_expenses.schemas import (
    ReimbursementCreate,
    SharedExpenseCreate,
    SharedExpenseDetail,
    SharedExpenseRead,
)
from app.shared_expenses.service import SharedExpenseService

router = APIRouter()


@router.post("", response_model=ApiResponse[SharedExpenseRead])
async def create_shared_expense(
    payload: SharedExpenseCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SharedExpenseRead]:
    shared_expense = await SharedExpenseService(db).create_shared_expense(
        user=user,
        payload=payload,
    )
    return ok(shared_expense)


@router.get("", response_model=ApiResponse[list[SharedExpenseRead]])
async def list_shared_expenses(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[SharedExpenseRead]]:
    shared_expenses = await SharedExpenseService(db).list_shared_expenses(user=user)
    return ok(shared_expenses)


@router.get("/{shared_expense_id}", response_model=ApiResponse[SharedExpenseDetail])
async def get_shared_expense(
    shared_expense_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SharedExpenseDetail]:
    shared_expense = await SharedExpenseService(db).get_shared_expense_detail(
        user=user,
        shared_expense_id=shared_expense_id,
    )
    return ok(shared_expense)


@router.post("/{shared_expense_id}/reimbursements", response_model=ApiResponse[SharedExpenseRead])
async def create_reimbursement(
    shared_expense_id: uuid.UUID,
    payload: ReimbursementCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SharedExpenseRead]:
    shared_expense = await SharedExpenseService(db).create_reimbursement(
        user=user,
        shared_expense_id=shared_expense_id,
        payload=payload,
    )
    return ok(shared_expense)
