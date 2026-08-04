import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.goals.schemas import (
    EmergencyFundRead,
    GoalContributionCreate,
    GoalCreate,
    GoalProgressRead,
    GoalRead,
    GoalUpdate,
    PlannedExpenseCreate,
    PlannedExpenseRead,
    PlannedExpenseUpdate,
)
from app.goals.service import GoalService

router = APIRouter()
planned_expenses_router = APIRouter()
emergency_fund_router = APIRouter()


@router.post("", response_model=ApiResponse[GoalRead])
async def create_goal(
    payload: GoalCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[GoalRead]:
    goal = await GoalService(db).create_goal(user=user, payload=payload)
    return ok(goal)


@router.get("", response_model=ApiResponse[list[GoalRead]])
async def list_goals(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[GoalRead]]:
    goals = await GoalService(db).list_goals(user=user)
    return ok(goals)


@router.get("/{goal_id}", response_model=ApiResponse[GoalRead])
async def get_goal(
    goal_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[GoalRead]:
    goal = await GoalService(db).get_goal(user=user, goal_id=goal_id)
    return ok(goal)


@router.patch("/{goal_id}", response_model=ApiResponse[GoalRead])
async def update_goal(
    goal_id: uuid.UUID,
    payload: GoalUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[GoalRead]:
    goal = await GoalService(db).update_goal(user=user, goal_id=goal_id, payload=payload)
    return ok(goal)


@router.delete("/{goal_id}", response_model=ApiResponse[GoalRead])
async def delete_goal(
    goal_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[GoalRead]:
    goal = await GoalService(db).delete_goal(user=user, goal_id=goal_id)
    return ok(goal)


@router.post("/{goal_id}/contributions", response_model=ApiResponse[GoalRead])
async def add_goal_contribution(
    goal_id: uuid.UUID,
    payload: GoalContributionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[GoalRead]:
    goal = await GoalService(db).add_contribution(user=user, goal_id=goal_id, payload=payload)
    return ok(goal)


@router.get("/{goal_id}/progress", response_model=ApiResponse[GoalProgressRead])
async def get_goal_progress(
    goal_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[GoalProgressRead]:
    progress = await GoalService(db).get_progress(user=user, goal_id=goal_id)
    return ok(progress)


@planned_expenses_router.post("", response_model=ApiResponse[PlannedExpenseRead])
async def create_planned_expense(
    payload: PlannedExpenseCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[PlannedExpenseRead]:
    expense = await GoalService(db).create_planned_expense(user=user, payload=payload)
    return ok(expense)


@planned_expenses_router.get("", response_model=ApiResponse[list[PlannedExpenseRead]])
async def list_planned_expenses(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[PlannedExpenseRead]]:
    expenses = await GoalService(db).list_planned_expenses(user=user)
    return ok(expenses)


@planned_expenses_router.get("/{expense_id}", response_model=ApiResponse[PlannedExpenseRead])
async def get_planned_expense(
    expense_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[PlannedExpenseRead]:
    expense = await GoalService(db).get_planned_expense(user=user, expense_id=expense_id)
    return ok(expense)


@planned_expenses_router.patch("/{expense_id}", response_model=ApiResponse[PlannedExpenseRead])
async def update_planned_expense(
    expense_id: uuid.UUID,
    payload: PlannedExpenseUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[PlannedExpenseRead]:
    expense = await GoalService(db).update_planned_expense(
        user=user,
        expense_id=expense_id,
        payload=payload,
    )
    return ok(expense)


@planned_expenses_router.delete("/{expense_id}", response_model=ApiResponse[PlannedExpenseRead])
async def delete_planned_expense(
    expense_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[PlannedExpenseRead]:
    expense = await GoalService(db).delete_planned_expense(user=user, expense_id=expense_id)
    return ok(expense)


@emergency_fund_router.get("", response_model=ApiResponse[EmergencyFundRead])
async def get_emergency_fund(
    monthly_essential_expense: Decimal | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[EmergencyFundRead]:
    emergency_fund = await GoalService(db).emergency_fund(
        user=user,
        monthly_essential_expense=monthly_essential_expense,
    )
    return ok(emergency_fund)
