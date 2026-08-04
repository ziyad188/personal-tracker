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
from app.ledger.models import EntrySide, TransactionStatus, TransactionType
from app.ledger.schemas import TransactionCreate, TransactionEntryCreate
from app.ledger.service import LedgerService
from fastapi import HTTPException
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


async def create_account(
    session: AsyncSession,
    user,
    name: str,
    account_type: AccountType,
):
    return await AccountService(session).create_account(
        user=user,
        payload=AccountCreate(
            name=name,
            account_type=account_type,
            currency="INR",
        ),
    )


def transaction_payload(
    debit_account_id,
    credit_account_id,
    amount: Decimal = Decimal("100.00"),
    transaction_type: TransactionType = TransactionType.GENERAL,
) -> TransactionCreate:
    return TransactionCreate(
        transaction_date=date(2026, 8, 4),
        description="Ledger test transaction",
        transaction_type=transaction_type,
        entries=[
            TransactionEntryCreate(
                account_id=debit_account_id,
                side=EntrySide.DEBIT,
                amount=amount,
                currency="INR",
            ),
            TransactionEntryCreate(
                account_id=credit_account_id,
                side=EntrySide.CREDIT,
                amount=amount,
                currency="INR",
            ),
        ],
    )


@pytest.mark.asyncio
async def test_balanced_transaction_posts_and_updates_account_balances(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Bank", AccountType.BANK)
    equity = await create_account(session, user, "Opening Offset", AccountType.LIABILITY)
    service = LedgerService(session)

    transaction = await service.create_transaction(
        user=user,
        payload=transaction_payload(
            bank.id,
            equity.id,
            Decimal("250.25"),
            TransactionType.OPENING_BALANCE,
        ),
    )
    assert transaction.status == TransactionStatus.DRAFT

    posted = await service.post_transaction(user=user, transaction_id=transaction.id)
    assert posted.status == TransactionStatus.POSTED
    assert posted.posted_at is not None

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    fresh_equity = await AccountService(session).get_account(user=user, account_id=equity.id)
    assert fresh_bank.current_balance == Decimal("250.25")
    assert fresh_equity.current_balance == Decimal("-250.25")

    entries = await service.list_account_entries(user=user, account_id=bank.id)
    assert entries.running_balance == Decimal("250.25")
    assert len(entries.entries) == 1


@pytest.mark.asyncio
async def test_unbalanced_transaction_is_rejected_and_does_not_post(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Bank", AccountType.BANK)
    cash = await create_account(session, user, "Cash", AccountType.CASH)
    service = LedgerService(session)

    with pytest.raises(HTTPException):
        await service.create_transaction(
            user=user,
            payload=TransactionCreate(
                transaction_date=date(2026, 8, 4),
                description="Bad transaction",
                entries=[
                    TransactionEntryCreate(
                        account_id=bank.id,
                        side=EntrySide.DEBIT,
                        amount=Decimal("100.00"),
                        currency="INR",
                    ),
                    TransactionEntryCreate(
                        account_id=cash.id,
                        side=EntrySide.CREDIT,
                        amount=Decimal("99.99"),
                        currency="INR",
                    ),
                ],
            ),
        )

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    fresh_cash = await AccountService(session).get_account(user=user, account_id=cash.id)
    assert fresh_bank.current_balance == Decimal("0.00")
    assert fresh_cash.current_balance == Decimal("0.00")


@pytest.mark.asyncio
async def test_reversal_restores_balances_and_prevents_double_reversal(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Bank", AccountType.BANK)
    cash = await create_account(session, user, "Cash", AccountType.CASH)
    service = LedgerService(session)
    transaction = await service.create_transaction(
        user=user,
        payload=transaction_payload(bank.id, cash.id, Decimal("75.00")),
    )
    await service.post_transaction(user=user, transaction_id=transaction.id)

    reversal = await service.reverse_transaction(user=user, transaction_id=transaction.id)
    assert reversal.status == TransactionStatus.POSTED
    assert reversal.transaction_type == TransactionType.REVERSAL

    original = await service.get_transaction(user=user, transaction_id=transaction.id)
    assert original.status == TransactionStatus.REVERSED
    assert original.reversed_at is not None

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    fresh_cash = await AccountService(session).get_account(user=user, account_id=cash.id)
    assert fresh_bank.current_balance == Decimal("0.00")
    assert fresh_cash.current_balance == Decimal("0.00")

    with pytest.raises(HTTPException):
        await service.reverse_transaction(user=user, transaction_id=transaction.id)


@pytest.mark.asyncio
async def test_posted_transactions_are_immutable_to_posting_operations(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Bank", AccountType.BANK)
    cash = await create_account(session, user, "Cash", AccountType.CASH)
    service = LedgerService(session)
    transaction = await service.create_transaction(
        user=user,
        payload=transaction_payload(bank.id, cash.id, Decimal("10.00")),
    )
    await service.post_transaction(user=user, transaction_id=transaction.id)

    with pytest.raises(HTTPException):
        await service.post_transaction(user=user, transaction_id=transaction.id)


@pytest.mark.asyncio
async def test_list_transactions_filters_by_account_and_status(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Bank", AccountType.BANK)
    cash = await create_account(session, user, "Cash", AccountType.CASH)
    card = await create_account(session, user, "Card", AccountType.CREDIT_CARD)
    service = LedgerService(session)

    posted = await service.create_transaction(
        user=user,
        payload=transaction_payload(bank.id, cash.id, Decimal("20.00")),
    )
    await service.post_transaction(user=user, transaction_id=posted.id)
    draft = await service.create_transaction(
        user=user,
        payload=transaction_payload(card.id, cash.id, Decimal("15.00")),
    )

    all_transactions = await service.list_transactions(user=user)
    assert [transaction.id for transaction in all_transactions] == [draft.id, posted.id]

    posted_transactions = await service.list_transactions(
        user=user,
        transaction_status=TransactionStatus.POSTED,
    )
    assert [transaction.id for transaction in posted_transactions] == [posted.id]

    bank_transactions = await service.list_transactions(user=user, account_id=bank.id)
    assert [transaction.id for transaction in bank_transactions] == [posted.id]


@pytest.mark.asyncio
async def test_posting_rolls_back_all_balance_updates_on_late_failure(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Bank", AccountType.BANK)
    cash = await create_account(session, user, "Cash", AccountType.CASH)
    service = LedgerService(session)
    transaction = await service.create_transaction(
        user=user,
        payload=transaction_payload(bank.id, cash.id, Decimal("30.00")),
    )
    transaction_id = transaction.id

    original_audit = service._audit

    async def fail_audit(*args, **kwargs):
        raise RuntimeError("forced rollback")

    service._audit = fail_audit
    with pytest.raises(RuntimeError):
        await service.post_transaction(user=user, transaction_id=transaction_id)
    service._audit = original_audit
    await session.refresh(user)

    fresh_transaction = await service.get_transaction(user=user, transaction_id=transaction_id)
    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    fresh_cash = await AccountService(session).get_account(user=user, account_id=cash.id)
    assert fresh_transaction.status == TransactionStatus.DRAFT
    assert fresh_bank.current_balance == Decimal("0.00")
    assert fresh_cash.current_balance == Decimal("0.00")
