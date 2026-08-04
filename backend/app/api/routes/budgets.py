import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.budgets.schemas import BudgetCreate, BudgetRead, BudgetUpdate, SafeToSpendRead
from app.budgets.service import BudgetService
from app.core.responses import ApiResponse, ok
from app.db.session import get_db

router = APIRouter()


@router.post("", response_model=ApiResponse[BudgetRead])
async def create_budget(
    payload: BudgetCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[BudgetRead]:
    budget = await BudgetService(db).create_budget(user=user, payload=payload)
    return ok(budget)


@router.get("", response_model=ApiResponse[list[BudgetRead]])
async def list_budgets(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[BudgetRead]]:
    budgets = await BudgetService(db).list_budgets(user=user)
    return ok(budgets)


@router.get("/current", response_model=ApiResponse[BudgetRead | None])
async def get_current_budget(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[BudgetRead | None]:
    budget = await BudgetService(db).get_current_budget(user=user)
    return ok(budget)


@router.get("/{budget_id}", response_model=ApiResponse[BudgetRead])
async def get_budget(
    budget_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[BudgetRead]:
    budget = await BudgetService(db).get_budget(user=user, budget_id=budget_id)
    return ok(budget)


@router.patch("/{budget_id}", response_model=ApiResponse[BudgetRead])
async def update_budget(
    budget_id: uuid.UUID,
    payload: BudgetUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[BudgetRead]:
    budget = await BudgetService(db).update_budget(user=user, budget_id=budget_id, payload=payload)
    return ok(budget)


safe_to_spend_router = APIRouter()


@safe_to_spend_router.get("", response_model=ApiResponse[SafeToSpendRead])
async def get_safe_to_spend(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SafeToSpendRead]:
    safe = await BudgetService(db).safe_to_spend(user=user)
    return ok(safe)
