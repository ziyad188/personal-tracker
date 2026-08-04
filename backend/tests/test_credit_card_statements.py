from collections.abc import AsyncIterator
from datetime import date
from decimal import Decimal

import pytest
from app.accounts.models import AccountType
from app.accounts.schemas import AccountCreate
from app.accounts.service import AccountService
from app.auth.security import hash_password
from app.auth.service import AuthService
from app.credit_cards.models import CardNetwork, StatementPaymentStatus, StatementStatus
from app.credit_cards.schemas import (
    CreditCardCreate,
    CreditCardPurchaseCreate,
    CreditCardRefundCreate,
    CreditCardStatementCreate,
    CreditCardStatementPaymentCreate,
)
from app.credit_cards.service import CreditCardService
from app.db.base import Base
from app.transactions.models import CategoryType
from app.transactions.schemas import CategoryCreate, MerchantCreate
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
async def test_credit_card_statement_generation_payments_and_reconciliation(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_bank_account(session, user)
    transaction_service = TransactionWorkflowService(session)
    category = await transaction_service.create_category(
        user=user,
        payload=CategoryCreate(name="Food", category_type=CategoryType.EXPENSE),
    )
    merchant = await transaction_service.create_merchant(
        user=user,
        payload=MerchantCreate(name="Market"),
    )
    card_service = CreditCardService(session)
    card = await card_service.create_card(
        user=user,
        payload=CreditCardCreate(
            name="Daily Card",
            institution_name="Issuer",
            card_number="4111111111111234",
            network=CardNetwork.VISA,
            credit_limit=Decimal("1000.00"),
            currency="INR",
            billing_day=5,
            due_day=25,
            default_payment_account_id=bank.id,
        ),
    )

    await card_service.create_purchase(
        user=user,
        card_id=card.id,
        payload=CreditCardPurchaseCreate(
            amount=Decimal("200.00"),
            currency="INR",
            transaction_date=date(2026, 8, 4),
            description="Card groceries",
            category_id=category.id,
            merchant_id=merchant.id,
        ),
    )
    await card_service.create_refund(
        user=user,
        card_id=card.id,
        payload=CreditCardRefundCreate(
            amount=Decimal("50.00"),
            currency="INR",
            transaction_date=date(2026, 8, 5),
            description="Card refund",
            category_id=category.id,
            merchant_id=merchant.id,
        ),
    )

    statement = await card_service.create_statement(
        user=user,
        card_id=card.id,
        payload=CreditCardStatementCreate(
            statement_start_date=date(2026, 8, 1),
            statement_end_date=date(2026, 8, 31),
            due_date=date(2026, 9, 25),
            minimum_due=Decimal("25.00"),
        ),
    )
    assert statement.status == StatementStatus.DRAFT

    generated = await card_service.generate_statement(user=user, statement_id=statement.id)
    assert generated.statement.statement_balance == Decimal("150.00")
    assert generated.statement.total_due == Decimal("150.00")
    assert generated.statement.minimum_due == Decimal("25.00")
    assert generated.statement.payment_status == StatementPaymentStatus.UNPAID
    assert not generated.is_overdue
    assert len(generated.transactions) == 2
    assert [item.amount for item in generated.transactions] == [
        Decimal("200.00"),
        Decimal("-50.00"),
    ]

    partial = await card_service.pay_statement(
        user=user,
        statement_id=statement.id,
        payload=CreditCardStatementPaymentCreate(
            source_account_id=bank.id,
            amount=Decimal("50.00"),
            currency="INR",
            transaction_date=date(2026, 9, 10),
            description="Partial statement payment",
        ),
    )
    assert partial.statement.amount_paid == Decimal("50.00")
    assert partial.statement.total_due == Decimal("100.00")
    assert partial.remaining_due == Decimal("100.00")
    assert partial.statement.payment_status == StatementPaymentStatus.PARTIAL

    paid = await card_service.pay_statement(
        user=user,
        statement_id=statement.id,
        payload=CreditCardStatementPaymentCreate(
            source_account_id=bank.id,
            amount=Decimal("100.00"),
            currency="INR",
            transaction_date=date(2026, 9, 20),
            description="Final statement payment",
        ),
    )
    assert paid.statement.amount_paid == Decimal("150.00")
    assert paid.statement.total_due == Decimal("0.00")
    assert paid.remaining_due == Decimal("0.00")
    assert paid.statement.payment_status == StatementPaymentStatus.PAID

    reconciled = await card_service.reconcile_statement(user=user, statement_id=statement.id)
    assert reconciled.statement.status == StatementStatus.RECONCILED
    assert reconciled.statement.reconciled_at is not None


@pytest.mark.asyncio
async def test_unpaid_past_due_statement_is_overdue(session: AsyncSession) -> None:
    user = await create_owner(session)
    bank = await create_bank_account(session, user)
    card_service = CreditCardService(session)
    card = await card_service.create_card(
        user=user,
        payload=CreditCardCreate(
            name="Travel Card",
            credit_limit=Decimal("500.00"),
            currency="INR",
            billing_day=1,
            due_day=20,
            default_payment_account_id=bank.id,
        ),
    )

    statement = await card_service.create_statement(
        user=user,
        card_id=card.id,
        payload=CreditCardStatementCreate(
            statement_start_date=date(2020, 1, 1),
            statement_end_date=date(2020, 1, 31),
            due_date=date(2020, 2, 20),
            minimum_due=Decimal("10.00"),
        ),
    )
    statement.statement_balance = Decimal("100.00")
    statement.total_due = Decimal("100.00")
    await session.commit()

    detail = await card_service.get_statement_detail(user=user, statement_id=statement.id)
    assert detail.is_overdue
    assert detail.remaining_due == Decimal("100.00")
