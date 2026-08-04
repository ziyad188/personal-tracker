from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.dashboard.schemas import (
    DashboardAlertsRead,
    DashboardBudgetStatusRead,
    DashboardCashFlowRead,
    DashboardNetWorthRead,
    DashboardRecentTransactionsRead,
    DashboardSummaryRead,
    DashboardUpcomingItemRead,
)
from app.dashboard.service import DashboardService
from app.db.session import get_db

router = APIRouter()


@router.get("/summary", response_model=ApiResponse[DashboardSummaryRead])
async def get_dashboard_summary(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[DashboardSummaryRead]:
    summary = await DashboardService(db).summary(user=user)
    return ok(summary)


@router.get("/net-worth", response_model=ApiResponse[DashboardNetWorthRead])
async def get_dashboard_net_worth(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[DashboardNetWorthRead]:
    net_worth = await DashboardService(db).net_worth(user=user)
    return ok(net_worth)


@router.get("/cash-flow", response_model=ApiResponse[DashboardCashFlowRead])
async def get_dashboard_cash_flow(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[DashboardCashFlowRead]:
    cash_flow = await DashboardService(db).cash_flow(user=user)
    return ok(cash_flow)


@router.get("/upcoming", response_model=ApiResponse[list[DashboardUpcomingItemRead]])
async def get_dashboard_upcoming(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[DashboardUpcomingItemRead]]:
    upcoming = await DashboardService(db).upcoming(user=user)
    return ok(upcoming)


@router.get("/recent-transactions", response_model=ApiResponse[DashboardRecentTransactionsRead])
async def get_dashboard_recent_transactions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[DashboardRecentTransactionsRead]:
    transactions = await DashboardService(db).recent_transactions(user=user)
    return ok(transactions)


@router.get("/budget-status", response_model=ApiResponse[DashboardBudgetStatusRead])
async def get_dashboard_budget_status(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[DashboardBudgetStatusRead]:
    budget_status = await DashboardService(db).budget_status(user=user)
    return ok(budget_status)


@router.get("/alerts", response_model=ApiResponse[DashboardAlertsRead])
async def get_dashboard_alerts(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[DashboardAlertsRead]:
    alerts = await DashboardService(db).alerts(user=user)
    return ok(alerts)
