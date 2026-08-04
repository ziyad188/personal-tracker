from collections.abc import AsyncIterator
from datetime import date
from decimal import Decimal

import pytest
from app.accounts.models import AccountType
from app.accounts.schemas import AccountCreate
from app.accounts.service import AccountService
from app.auth.security import hash_password
from app.auth.service import AuthService
from app.db.base import Base
from app.people.models import PeopleLedgerStatus
from app.people.schemas import (
    BorrowingCreate,
    BorrowingRepaymentCreate,
    ContactCreate,
    ReceivableCreate,
    ReceivableRepaymentCreate,
    ReceivableWriteOffCreate,
)
from app.people.service import PeopleService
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


async def create_bank_account(session: AsyncSession, user, name: str = "Bank"):
    return await AccountService(session).create_account(
        user=user,
        payload=AccountCreate(
            name=name,
            account_type=AccountType.BANK,
            currency="INR",
            current_balance=Decimal("1000.00"),
            available_balance=Decimal("1000.00"),
        ),
    )


@pytest.mark.asyncio
async def test_receivable_partial_repayment_overdue_and_writeoff(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_bank_account(session, user)
    service = PeopleService(session)
    contact = await service.create_contact(
        user=user,
        payload=ContactCreate(name="Aisha", email="aisha@example.com"),
    )

    receivable = await service.create_receivable(
        user=user,
        payload=ReceivableCreate(
            contact_id=contact.id,
            source_account_id=bank.id,
            amount=Decimal("300.00"),
            currency="INR",
            lent_on=date(2026, 8, 4),
            due_date=date(2020, 1, 1),
            description="Emergency loan",
        ),
    )
    assert receivable.remaining_amount == Decimal("300.00")
    assert receivable.is_overdue

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    assert fresh_bank.current_balance == Decimal("700.00")

    partial = await service.create_receivable_repayment(
        user=user,
        receivable_id=receivable.id,
        payload=ReceivableRepaymentCreate(
            destination_account_id=bank.id,
            amount=Decimal("125.00"),
            currency="INR",
            paid_on=date(2026, 8, 10),
        ),
    )
    assert partial.amount_repaid == Decimal("125.00")
    assert partial.remaining_amount == Decimal("175.00")
    assert partial.status == PeopleLedgerStatus.PARTIAL

    detail = await service.get_receivable_detail(user=user, receivable_id=receivable.id)
    assert len(detail.repayments) == 1
    assert len(detail.transaction.entries) == 2

    written_off = await service.write_off_receivable(
        user=user,
        receivable_id=receivable.id,
        payload=ReceivableWriteOffCreate(
            written_off_on=date(2026, 8, 12),
            notes="Will not collect",
        ),
    )
    assert written_off.amount_written_off == Decimal("175.00")
    assert written_off.remaining_amount == Decimal("0.00")
    assert written_off.status == PeopleLedgerStatus.WRITTEN_OFF


@pytest.mark.asyncio
async def test_borrowing_repayment_and_contact_ledger(session: AsyncSession) -> None:
    user = await create_owner(session)
    bank = await create_bank_account(session, user)
    service = PeopleService(session)
    contact = await service.create_contact(user=user, payload=ContactCreate(name="Omar"))

    receivable = await service.create_receivable(
        user=user,
        payload=ReceivableCreate(
            contact_id=contact.id,
            source_account_id=bank.id,
            amount=Decimal("200.00"),
            currency="INR",
            lent_on=date(2026, 8, 4),
            due_date=date(2026, 8, 30),
            description="Trip advance",
        ),
    )
    borrowing = await service.create_borrowing(
        user=user,
        payload=BorrowingCreate(
            contact_id=contact.id,
            destination_account_id=bank.id,
            amount=Decimal("80.00"),
            currency="INR",
            borrowed_on=date(2026, 8, 5),
            due_date=date(2026, 9, 1),
            description="Cash borrowed",
        ),
    )
    assert borrowing.remaining_amount == Decimal("80.00")

    repaid = await service.create_borrowing_repayment(
        user=user,
        borrowing_id=borrowing.id,
        payload=BorrowingRepaymentCreate(
            source_account_id=bank.id,
            amount=Decimal("30.00"),
            currency="INR",
            paid_on=date(2026, 8, 7),
        ),
    )
    assert repaid.remaining_amount == Decimal("50.00")
    assert repaid.status == PeopleLedgerStatus.PARTIAL

    ledger = await service.get_contact_ledger(user=user, contact_id=contact.id)
    assert ledger.total_receivable == Decimal("200.00")
    assert ledger.total_borrowed == Decimal("50.00")
    assert ledger.net_position == Decimal("150.00")
    assert ledger.receivables[0].id == receivable.id
