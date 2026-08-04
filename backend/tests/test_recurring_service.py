from collections.abc import AsyncIterator
from datetime import date, timedelta
from decimal import Decimal

import pytest
from app.accounts.models import AccountType
from app.accounts.schemas import AccountCreate
from app.accounts.service import AccountService
from app.auth.security import hash_password, utc_now
from app.auth.service import AuthService
from app.db.base import Base
from app.recurring.models import (
    OccurrenceStatus,
    RecurrenceFrequency,
    RecurringMode,
    RecurringStatus,
)
from app.recurring.schemas import RecurringTransactionCreate, SubscriptionCreate
from app.recurring.service import RecurringService
from app.transactions.models import CategoryType, WorkflowTransactionType
from app.transactions.schemas import CategoryCreate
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


async def create_bank_account(session: AsyncSession, user):
    return await AccountService(session).create_account(
        user=user,
        payload=AccountCreate(
            name="Bank",
            account_type=AccountType.BANK,
            currency="INR",
            current_balance=Decimal("1000.00"),
            available_balance=Decimal("1000.00"),
        ),
    )


@pytest.mark.asyncio
async def test_recurring_auto_create_is_idempotent_pause_resume_and_skip(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_bank_account(session, user)
    category = await TransactionWorkflowService(session).create_category(
        user=user,
        payload=CategoryCreate(name="Bills", category_type=CategoryType.EXPENSE),
    )
    service = RecurringService(session)
    due_today = utc_now().date()

    recurring = await service.create_recurring_transaction(
        user=user,
        payload=RecurringTransactionCreate(
            name="Internet bill",
            transaction_type=WorkflowTransactionType.EXPENSE,
            mode=RecurringMode.AUTO_CREATE,
            frequency=RecurrenceFrequency.MONTHLY,
            start_date=due_today,
            source_account_id=bank.id,
            category_id=category.id,
            amount=Decimal("60.00"),
            currency="INR",
            description="Internet bill",
        ),
    )
    assert recurring.next_due_date == due_today

    generated = await service.generate_due_occurrences(user=user)
    assert len(generated) == 1
    assert generated[0].occurrence.status == OccurrenceStatus.CREATED
    assert generated[0].transaction is not None

    second_run = await service.generate_due_occurrences(user=user)
    assert second_run == []

    fresh = await service.get_recurring_transaction(user=user, recurring_id=recurring.id)
    assert fresh.next_due_date is not None
    assert fresh.next_due_date > due_today
    assert len(fresh.occurrences) == 1

    paused = await service.pause_recurring_transaction(user=user, recurring_id=recurring.id)
    assert paused.status == RecurringStatus.PAUSED
    assert await service.generate_due_occurrences(user=user) == []

    resumed = await service.resume_recurring_transaction(user=user, recurring_id=recurring.id)
    assert resumed.status == RecurringStatus.ACTIVE
    skipped = await service.skip_next_occurrence(user=user, recurring_id=recurring.id)
    assert skipped.occurrences[-1].status == OccurrenceStatus.SKIPPED


@pytest.mark.asyncio
async def test_missed_reminder_and_subscription_annual_cost(session: AsyncSession) -> None:
    user = await create_owner(session)
    bank = await create_bank_account(session, user)
    category = await TransactionWorkflowService(session).create_category(
        user=user,
        payload=CategoryCreate(name="Streaming", category_type=CategoryType.EXPENSE),
    )
    service = RecurringService(session)

    reminder = await service.create_recurring_transaction(
        user=user,
        payload=RecurringTransactionCreate(
            name="Reminder only bill",
            transaction_type=WorkflowTransactionType.EXPENSE,
            mode=RecurringMode.REMINDER,
            frequency=RecurrenceFrequency.MONTHLY,
            start_date=utc_now().date() - timedelta(days=3),
            source_account_id=bank.id,
            category_id=category.id,
            amount=Decimal("25.00"),
            currency="INR",
            description="Reminder only bill",
        ),
    )
    assert reminder.is_missed

    subscription = await service.create_subscription(
        user=user,
        payload=SubscriptionCreate(
            name="Music",
            account_id=bank.id,
            category_id=category.id,
            amount=Decimal("10.00"),
            currency="INR",
            frequency=RecurrenceFrequency.MONTHLY,
            started_on=date(2026, 8, 1),
            next_due_date=date(2026, 9, 1),
        ),
    )
    assert subscription.annual_cost == Decimal("120.00")
