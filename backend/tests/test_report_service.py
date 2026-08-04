from collections.abc import AsyncIterator
from decimal import Decimal

import pytest
from app.accounts.models import AccountType
from app.accounts.schemas import AccountCreate
from app.accounts.service import AccountService
from app.auth.security import hash_password, utc_now
from app.auth.service import AuthService
from app.db.base import Base
from app.reports.service import ReportService, to_csv
from app.transactions.models import CategoryType
from app.transactions.schemas import (
    CategoryCreate,
    ExpenseCreate,
    IncomeCreate,
    RefundCreate,
    TransferCreate,
)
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


async def create_account(session: AsyncSession, user, name: str):
    return await AccountService(session).create_account(
        user=user,
        payload=AccountCreate(
            name=name,
            account_type=AccountType.BANK,
            currency="INR",
            current_balance=Decimal("0.00"),
            available_balance=Decimal("0.00"),
        ),
    )


@pytest.mark.asyncio
async def test_reports_use_posted_transactions_filters_and_refunds_reduce_expenses(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Checking")
    savings = await create_account(session, user, "Savings")
    workflow = TransactionWorkflowService(session)
    salary = await workflow.create_category(
        user=user,
        payload=CategoryCreate(name="Salary", category_type=CategoryType.INCOME),
    )
    food = await workflow.create_category(
        user=user,
        payload=CategoryCreate(name="Food", category_type=CategoryType.EXPENSE),
    )
    travel = await workflow.create_category(
        user=user,
        payload=CategoryCreate(name="Travel", category_type=CategoryType.EXPENSE),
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
            category_id=salary.id,
        ),
    )
    await workflow.create_expense(
        user=user,
        payload=ExpenseCreate(
            account_id=bank.id,
            amount=Decimal("200.00"),
            currency="INR",
            transaction_date=today,
            description="Food",
            category_id=food.id,
        ),
    )
    await workflow.create_expense(
        user=user,
        payload=ExpenseCreate(
            account_id=bank.id,
            amount=Decimal("50.00"),
            currency="INR",
            transaction_date=today,
            description="Travel",
            category_id=travel.id,
        ),
    )
    await workflow.create_refund(
        user=user,
        payload=RefundCreate(
            account_id=bank.id,
            amount=Decimal("25.00"),
            currency="INR",
            transaction_date=today,
            description="Food refund",
            category_id=food.id,
        ),
    )
    await workflow.create_transfer(
        user=user,
        payload=TransferCreate(
            source_account_id=bank.id,
            destination_account_id=savings.id,
            amount=Decimal("100.00"),
            currency="INR",
            transaction_date=today,
            description="Savings transfer",
        ),
    )

    service = ReportService(session)
    income_expense = await service.income_expense(
        user=user,
        start_date=today,
        end_date=today,
    )
    assert income_expense.totals.income == Decimal("1000.00")
    assert income_expense.totals.expenses == Decimal("250.00")
    assert income_expense.totals.refunds == Decimal("25.00")
    assert income_expense.totals.net_expenses == Decimal("225.00")
    assert income_expense.totals.savings == Decimal("775.00")

    food_report = await service.category_spending(
        user=user,
        start_date=today,
        end_date=today,
        category_id=food.id,
    )
    assert food_report.total == Decimal("175.00")
    assert food_report.rows[0].name == "Food"

    account_report = await service.account_spending(
        user=user,
        start_date=today,
        end_date=today,
        account_id=bank.id,
    )
    assert account_report.total == Decimal("225.00")

    cash_flow = await service.cash_flow(user=user, start_date=today, end_date=today)
    assert cash_flow.income == Decimal("1000.00")
    assert cash_flow.expenses == Decimal("225.00")

    csv_text = to_csv([{"name": "Food", "amount": Decimal("175.00")}])
    assert "name,amount" in csv_text
    assert "Food,175.00" in csv_text
