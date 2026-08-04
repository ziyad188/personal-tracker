from collections.abc import AsyncIterator
from decimal import Decimal

import pytest
from app.accounts.models import AccountType
from app.accounts.schemas import AccountCreate
from app.accounts.service import AccountService
from app.auth.security import hash_password, utc_now
from app.auth.service import AuthService
from app.dashboard.service import DashboardService
from app.db.base import Base
from app.transactions.models import CategoryType
from app.transactions.schemas import CategoryCreate, ExpenseCreate, IncomeCreate
from app.transactions.service import TransactionWorkflowService
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine


@pytest.fixture
async def session() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as db:
        yield db

    await engine.dispose()


async def create_owner(session: AsyncSession, email: str = "owner@example.com"):
    service = AuthService(session)
    async with service.transaction():
        user = await service.repository.create_user(
            email=email,
            full_name="Owner",
            password_hash=hash_password("correct-password"),
        )
        await service.repository.create_user_settings(user_id=user.id)
    return user


@pytest.mark.asyncio
async def test_dashboard_summary_cash_flow_net_worth_and_recent_transactions(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    account_service = AccountService(session)
    bank = await account_service.create_account(
        user=user,
        payload=AccountCreate(
            name="Checking",
            account_type=AccountType.BANK,
            currency="INR",
            current_balance=Decimal("100.00"),
            available_balance=Decimal("100.00"),
        ),
    )
    await account_service.create_account(
        user=user,
        payload=AccountCreate(
            name="Cash",
            account_type=AccountType.CASH,
            currency="INR",
            current_balance=Decimal("25.00"),
            available_balance=Decimal("25.00"),
        ),
    )
    workflow = TransactionWorkflowService(session)
    income_category = await workflow.create_category(
        user=user,
        payload=CategoryCreate(name="Salary", category_type=CategoryType.INCOME),
    )
    expense_category = await workflow.create_category(
        user=user,
        payload=CategoryCreate(name="Food", category_type=CategoryType.EXPENSE),
    )
    today = utc_now().date()

    await workflow.create_income(
        user=user,
        payload=IncomeCreate(
            account_id=bank.id,
            amount=Decimal("1000.00"),
            currency="INR",
            transaction_date=today,
            description="Salary",
            category_id=income_category.id,
        ),
    )
    await workflow.create_expense(
        user=user,
        payload=ExpenseCreate(
            account_id=bank.id,
            amount=Decimal("200.00"),
            currency="INR",
            transaction_date=today,
            description="Groceries",
            category_id=expense_category.id,
        ),
    )

    service = DashboardService(session)
    cash_flow = await service.cash_flow(user=user)
    assert cash_flow.income == Decimal("1000.00")
    assert cash_flow.expenses == Decimal("200.00")
    assert cash_flow.savings == Decimal("800.00")

    net_worth = await service.net_worth(user=user)
    assert net_worth.bank_balance == Decimal("900.00")
    assert net_worth.cash_balance == Decimal("25.00")
    assert net_worth.net_worth == Decimal("925.00")

    recent = await service.recent_transactions(user=user)
    assert len(recent.transactions) == 2

    budget_status = await service.budget_status(user=user)
    assert budget_status.safe_to_spend.safe_to_spend == Decimal("925.00")

    summary = await service.summary(user=user)
    assert summary.net_worth == Decimal("925.00")
    assert summary.monthly_income == Decimal("1000.00")
    assert summary.monthly_expenses == Decimal("200.00")
