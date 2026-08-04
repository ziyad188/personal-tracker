from collections.abc import AsyncIterator
from datetime import date
from decimal import Decimal

import pytest
from app.accounts.models import AccountType
from app.accounts.schemas import AccountCreate
from app.accounts.service import AccountService
from app.auth.security import hash_password
from app.auth.service import AuthService
from app.credit_cards.models import CardNetwork
from app.credit_cards.schemas import (
    CreditCardCreate,
    CreditCardPaymentCreate,
    CreditCardPurchaseCreate,
    CreditCardRefundCreate,
)
from app.credit_cards.service import CreditCardService
from app.db.base import Base
from app.transactions.models import CategoryType, WorkflowTransactionType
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
async def test_credit_card_purchase_refund_payment_and_overpayment(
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
    assert card.card_number_mask == "****1234"
    assert card.account.account_type == AccountType.CREDIT_CARD

    purchase = await card_service.create_purchase(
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
    assert purchase.splits[0].split_type == WorkflowTransactionType.EXPENSE

    summary = await card_service.get_summary(user=user, card_id=card.id)
    assert summary.current_outstanding == Decimal("200.00")
    assert summary.available_limit == Decimal("800.00")
    assert summary.utilization_percent == Decimal("20.00")

    refund = await card_service.create_refund(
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
    assert refund.splits[0].split_type == WorkflowTransactionType.REFUND
    summary = await card_service.get_summary(user=user, card_id=card.id)
    assert summary.current_outstanding == Decimal("150.00")
    assert summary.available_limit == Decimal("850.00")

    payment = await card_service.create_payment(
        user=user,
        card_id=card.id,
        payload=CreditCardPaymentCreate(
            source_account_id=bank.id,
            amount=Decimal("200.00"),
            currency="INR",
            transaction_date=date(2026, 8, 6),
            description="Card payment",
        ),
    )
    assert payment.splits[0].split_type == WorkflowTransactionType.TRANSFER
    summary = await card_service.get_summary(user=user, card_id=card.id)
    assert summary.current_outstanding == Decimal("0.00")
    assert summary.available_limit == Decimal("1050.00")
    assert summary.is_overpaid

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    assert fresh_bank.current_balance == Decimal("800.00")

    transactions = await card_service.list_transactions(user=user, card_id=card.id)
    assert len(transactions.transactions) == 3
