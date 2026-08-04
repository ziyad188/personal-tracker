from collections.abc import AsyncIterator
from decimal import Decimal

import pytest
from app.accounts.models import AccountBalanceSnapshot, AccountStatus, AccountType
from app.accounts.schemas import AccountCreate, AccountUpdate
from app.accounts.service import AccountService
from app.auth.security import hash_password
from app.auth.service import AuthService
from app.db.base import Base
from fastapi import HTTPException
from sqlalchemy import func, select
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
async def test_create_accounts_masks_numbers_and_builds_summary(session: AsyncSession) -> None:
    user = await create_owner(session)
    service = AccountService(session)

    bank = await service.create_account(
        user=user,
        payload=AccountCreate(
            name="Salary Checking",
            account_type=AccountType.BANK,
            currency="inr",
            institution_name="Local Bank",
            current_balance=Decimal("1500.25"),
            available_balance=Decimal("1200.00"),
            account_number="1234-5678-9012",
            include_in_safe_to_spend=True,
        ),
    )
    cash = await service.create_account(
        user=user,
        payload=AccountCreate(
            name="Pocket Cash",
            account_type=AccountType.CASH,
            currency="INR",
            current_balance=Decimal("75.00"),
            include_in_safe_to_spend=True,
        ),
    )

    assert bank.account_number_last4 == "9012"
    assert bank.account_number_mask == "****9012"
    assert bank.currency == "INR"
    assert bank.institution is not None
    assert bank.institution.name == "Local Bank"

    accounts, summary = await service.list_accounts(user=user)
    assert [account.name for account in accounts] == ["Pocket Cash", "Salary Checking"]
    assert summary.active_count == 2
    assert summary.net_worth_total == Decimal("1575.25")
    assert summary.safe_to_spend_total == Decimal("1275.00")
    assert summary.by_type[AccountType.BANK] == 1
    assert summary.by_type[AccountType.CASH] == 1

    snapshot_count = await session.scalar(select(func.count(AccountBalanceSnapshot.id)))
    assert snapshot_count == 2
    assert cash.account_number_mask is None


@pytest.mark.asyncio
async def test_update_balance_creates_snapshot_and_archive_stays_in_history(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    service = AccountService(session)
    account = await service.create_account(
        user=user,
        payload=AccountCreate(
            name="Credit Card",
            account_type=AccountType.CREDIT_CARD,
            currency="INR",
            current_balance=Decimal("-250.00"),
            include_in_safe_to_spend=False,
        ),
    )

    updated = await service.update_account(
        user=user,
        account_id=account.id,
        payload=AccountUpdate(current_balance=Decimal("-325.50")),
    )
    assert updated.current_balance == Decimal("-325.50")

    balance = await service.get_balance(user=user, account_id=account.id)
    assert balance.current_balance == Decimal("-325.50")
    assert balance.latest_snapshot_at is not None

    archived = await service.archive_account(user=user, account_id=account.id)
    assert archived.status == AccountStatus.ARCHIVED
    assert archived.archived_at is not None

    active_accounts, active_summary = await service.list_accounts(user=user)
    assert active_accounts == []
    assert active_summary.active_count == 0

    history_accounts, history_summary = await service.list_accounts(
        user=user,
        include_archived=True,
    )
    assert [history_account.id for history_account in history_accounts] == [account.id]
    assert history_summary.archived_count == 1

    summary = await service.get_summary(user=user, account_id=account.id)
    assert summary.snapshot_count == 2


@pytest.mark.asyncio
async def test_account_access_is_user_owned(session: AsyncSession) -> None:
    user = await create_owner(session, "owner@example.com")
    other_user = await create_owner(session, "other@example.com")
    service = AccountService(session)
    account = await service.create_account(
        user=user,
        payload=AccountCreate(
            name="Wallet",
            account_type=AccountType.WALLET,
            currency="INR",
        ),
    )

    with pytest.raises(HTTPException):
        await service.get_account(user=other_user, account_id=account.id)

    with pytest.raises(HTTPException):
        await service.update_account(
            user=other_user,
            account_id=account.id,
            payload=AccountUpdate(name="Should not update"),
        )
