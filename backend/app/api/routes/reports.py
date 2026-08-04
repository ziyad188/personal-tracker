import uuid
from datetime import date
from typing import Any

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ok
from app.db.session import get_db
from app.reports.service import ReportService, to_csv

router = APIRouter()


@router.get("/income-expense")
async def income_expense_report(
    start_date: date | None = None,
    end_date: date | None = None,
    category_id: uuid.UUID | None = None,
    export: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Any:
    report = await ReportService(db).income_expense(
        user=user,
        start_date=start_date,
        end_date=end_date,
        category_id=category_id,
    )
    if export == "csv":
        return csv_response(
            "income-expense.csv",
            [
                {
                    "period": row.period,
                    "income": row.income,
                    "expenses": row.expenses,
                    "refunds": row.refunds,
                    "net_expenses": row.net_expenses,
                    "savings": row.savings,
                }
                for row in report.periods
            ],
        )
    return ok(report)


@router.get("/cash-flow")
async def cash_flow_report(
    start_date: date | None = None,
    end_date: date | None = None,
    export: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Any:
    report = await ReportService(db).cash_flow(
        user=user,
        start_date=start_date,
        end_date=end_date,
    )
    if export == "csv":
        return csv_response("cash-flow.csv", [report.model_dump()])
    return ok(report)


@router.get("/category-spending")
async def category_spending_report(
    start_date: date | None = None,
    end_date: date | None = None,
    category_id: uuid.UUID | None = None,
    export: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Any:
    report = await ReportService(db).category_spending(
        user=user,
        start_date=start_date,
        end_date=end_date,
        category_id=category_id,
    )
    if export == "csv":
        return csv_response("category-spending.csv", [row.model_dump() for row in report.rows])
    return ok(report)


@router.get("/account-spending")
async def account_spending_report(
    start_date: date | None = None,
    end_date: date | None = None,
    account_id: uuid.UUID | None = None,
    export: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Any:
    report = await ReportService(db).account_spending(
        user=user,
        start_date=start_date,
        end_date=end_date,
        account_id=account_id,
    )
    if export == "csv":
        return csv_response("account-spending.csv", [row.model_dump() for row in report.rows])
    return ok(report)


@router.get("/card-spending")
async def card_spending_report(
    start_date: date | None = None,
    end_date: date | None = None,
    export: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Any:
    report = await ReportService(db).card_spending(
        user=user,
        start_date=start_date,
        end_date=end_date,
    )
    if export == "csv":
        return csv_response("card-spending.csv", [row.model_dump() for row in report.rows])
    return ok(report)


@router.get("/net-worth")
async def net_worth_report(
    export: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Any:
    report = await ReportService(db).net_worth(user=user)
    if export == "csv":
        return csv_response("net-worth.csv", [report.model_dump()])
    return ok(report)


@router.get("/receivables")
async def receivables_report(
    export: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Any:
    report = await ReportService(db).receivables(user=user)
    if export == "csv":
        return csv_response("receivables.csv", [report.model_dump()])
    return ok(report)


@router.get("/budget-performance")
async def budget_performance_report(
    export: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Any:
    report = await ReportService(db).budget_performance(user=user)
    if export == "csv":
        return csv_response("budget-performance.csv", [row.model_dump() for row in report.rows])
    return ok(report)


def csv_response(filename: str, rows: list[dict[str, object]]) -> PlainTextResponse:
    return PlainTextResponse(
        to_csv(rows),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
