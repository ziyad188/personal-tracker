from collections.abc import AsyncIterator
from datetime import date
from decimal import Decimal

import pytest
from app.accounts.models import AccountType
from app.accounts.schemas import AccountCreate
from app.accounts.service import AccountService
from app.auth.security import hash_password
from app.auth.service import AuthService
from app.budgets.service import BudgetService
from app.db.base import Base
from app.goals.models import GoalType
from app.goals.schemas import (
    GoalContributionCreate,
    GoalCreate,
    PlannedExpenseCreate,
)
from app.goals.service import GoalService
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


async def create_account(session: AsyncSession, user, name: str, balance: Decimal):
    return await AccountService(session).create_account(
        user=user,
        payload=AccountCreate(
            name=name,
            account_type=AccountType.BANK,
            currency="INR",
            current_balance=balance,
            available_balance=balance,
        ),
    )


@pytest.mark.asyncio
async def test_goal_progress_includes_linked_balances_and_contributions(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    linked_account = await create_account(session, user, "Goal Savings", Decimal("400.00"))
    service = GoalService(session)

    goal = await service.create_goal(
        user=user,
        payload=GoalCreate(
            name="Travel",
            goal_type=GoalType.TRAVEL,
            target_amount=Decimal("1200.00"),
            current_amount=Decimal("100.00"),
            currency="INR",
            target_date=date(2026, 12, 31),
            monthly_contribution=Decimal("200.00"),
            linked_account_ids=[linked_account.id],
        ),
    )
    assert goal.progress.current_amount == Decimal("500.00")
    assert goal.progress.linked_balance_amount == Decimal("400.00")
    assert goal.progress.remaining_amount == Decimal("700.00")

    updated = await service.add_contribution(
        user=user,
        goal_id=goal.id,
        payload=GoalContributionCreate(
            amount=Decimal("150.00"),
            currency="INR",
            contribution_date=date(2026, 8, 4),
            account_id=linked_account.id,
        ),
    )
    assert len(updated.contributions) == 1
    assert updated.progress.current_amount == Decimal("650.00")
    assert updated.progress.required_monthly_contribution >= Decimal("0.00")


@pytest.mark.asyncio
async def test_planned_expense_reduces_safe_to_spend_and_emergency_months(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    emergency_account = await create_account(session, user, "Emergency", Decimal("900.00"))
    spending_account = await create_account(session, user, "Checking", Decimal("500.00"))
    service = GoalService(session)

    await service.create_goal(
        user=user,
        payload=GoalCreate(
            name="Emergency fund",
            goal_type=GoalType.EMERGENCY_FUND,
            target_amount=Decimal("1800.00"),
            current_amount=Decimal("0.00"),
            currency="INR",
            target_date=date(2027, 1, 31),
            linked_account_ids=[emergency_account.id],
        ),
    )
    await service.create_planned_expense(
        user=user,
        payload=PlannedExpenseCreate(
            name="Insurance",
            expected_amount=Decimal("300.00"),
            saved_amount=Decimal("50.00"),
            currency="INR",
            expected_date=date(2026, 9, 1),
            linked_account_id=spending_account.id,
            include_in_safe_to_spend=True,
        ),
    )

    emergency = await service.emergency_fund(
        user=user,
        monthly_essential_expense=Decimal("300.00"),
    )
    assert emergency.current_amount == Decimal("900.00")
    assert emergency.months_covered == Decimal("3.00")

    safe_to_spend = await BudgetService(session).safe_to_spend(user=user)
    assert safe_to_spend.planned_expense_reserve_amount == Decimal("250.00")
    assert safe_to_spend.safe_to_spend == Decimal("1150.00")
