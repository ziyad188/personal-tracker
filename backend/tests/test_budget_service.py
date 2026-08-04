from collections.abc import AsyncIterator
from datetime import date
from decimal import Decimal

import pytest
from app.accounts.models import AccountType
from app.accounts.schemas import AccountCreate
from app.accounts.service import AccountService
from app.auth.security import hash_password
from app.auth.service import AuthService
from app.budgets.models import BudgetAlertStatus
from app.budgets.schemas import BudgetCategoryCreate, BudgetCreate
from app.budgets.service import BudgetService
from app.db.base import Base
from app.transactions.models import CategoryType
from app.transactions.schemas import CategoryCreate, ExpenseCreate, RefundCreate, TransferCreate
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


async def create_account(session: AsyncSession, user, name: str, account_type: AccountType):
    return await AccountService(session).create_account(
        user=user,
        payload=AccountCreate(
            name=name,
            account_type=account_type,
            currency="INR",
            current_balance=Decimal("1000.00")
            if account_type == AccountType.BANK
            else Decimal("0.00"),
            available_balance=Decimal("1000.00")
            if account_type == AccountType.BANK
            else Decimal("0.00"),
        ),
    )


@pytest.mark.asyncio
async def test_budget_usage_refunds_transfers_thresholds_and_safe_to_spend(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Bank", AccountType.BANK)
    cash = await create_account(session, user, "Cash", AccountType.CASH)
    transaction_service = TransactionWorkflowService(session)
    food = await transaction_service.create_category(
        user=user,
        payload=CategoryCreate(name="Food", category_type=CategoryType.EXPENSE),
    )

    budget_service = BudgetService(session)
    budget = await budget_service.create_budget(
        user=user,
        payload=BudgetCreate(
            name="August",
            currency="INR",
            start_date=date(2026, 8, 1),
            end_date=date(2026, 8, 31),
            amount=Decimal("300.00"),
            reserved_emergency_amount=Decimal("100.00"),
            categories=[BudgetCategoryCreate(category_id=food.id, amount=Decimal("200.00"))],
            alert_thresholds=[Decimal("50.00"), Decimal("80.00"), Decimal("100.00")],
        ),
    )
    assert budget.net_usage_amount == Decimal("0.00")

    await transaction_service.create_expense(
        user=user,
        payload=ExpenseCreate(
            account_id=bank.id,
            amount=Decimal("180.00"),
            currency="INR",
            transaction_date=date(2026, 8, 4),
            description="Groceries",
            category_id=food.id,
        ),
    )
    await transaction_service.create_refund(
        user=user,
        payload=RefundCreate(
            account_id=bank.id,
            amount=Decimal("30.00"),
            currency="INR",
            transaction_date=date(2026, 8, 5),
            description="Grocery refund",
            category_id=food.id,
        ),
    )
    await transaction_service.create_transfer(
        user=user,
        payload=TransferCreate(
            source_account_id=bank.id,
            destination_account_id=cash.id,
            amount=Decimal("50.00"),
            currency="INR",
            transaction_date=date(2026, 8, 6),
            description="ATM cash",
        ),
    )

    updated = await budget_service.get_budget(user=user, budget_id=budget.id)
    assert updated.spent_amount == Decimal("180.00")
    assert updated.refunded_amount == Decimal("30.00")
    assert updated.net_usage_amount == Decimal("150.00")
    assert updated.remaining_amount == Decimal("150.00")
    assert updated.usage_percent == Decimal("50.00")
    assert updated.categories[0].spent_amount == Decimal("150.00")
    assert updated.categories[0].remaining_amount == Decimal("50.00")
    assert updated.alerts[0].status == BudgetAlertStatus.WARNING
    assert updated.alerts[1].status == BudgetAlertStatus.OK

    safe = await budget_service.safe_to_spend(user=user)
    assert safe.spendable_balance == Decimal("850.00")
    assert safe.reserved_emergency_amount == Decimal("100.00")
    assert safe.budget_remaining_amount == Decimal("150.00")
    assert safe.safe_to_spend == Decimal("600.00")
