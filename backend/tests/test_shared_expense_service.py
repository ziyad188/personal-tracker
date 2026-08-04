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
from app.people.schemas import ContactCreate
from app.people.service import PeopleService
from app.shared_expenses.models import SharedExpenseStatus
from app.shared_expenses.schemas import (
    ReimbursementCreate,
    SharedExpenseCreate,
    SharedExpenseParticipantCreate,
)
from app.shared_expenses.service import SharedExpenseService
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
async def test_shared_expense_links_original_expense_and_partial_reimbursement(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_bank_account(session, user)
    transaction_service = TransactionWorkflowService(session)
    category = await transaction_service.create_category(
        user=user,
        payload=CategoryCreate(name="Dining", category_type=CategoryType.EXPENSE),
    )
    merchant = await transaction_service.create_merchant(
        user=user,
        payload=MerchantCreate(name="Cafe"),
    )
    people_service = SharedExpenseService(session)
    contact_service = PeopleService(session)
    ali = await contact_service.create_contact(user=user, payload=ContactCreate(name="Ali"))
    sara = await contact_service.create_contact(user=user, payload=ContactCreate(name="Sara"))

    shared_expense = await people_service.create_shared_expense(
        user=user,
        payload=SharedExpenseCreate(
            payer_account_id=bank.id,
            category_id=category.id,
            merchant_id=merchant.id,
            total_amount=Decimal("120.00"),
            user_share_amount=Decimal("40.00"),
            currency="INR",
            expense_date=date(2026, 8, 4),
            description="Team dinner",
            participants=[
                SharedExpenseParticipantCreate(
                    contact_id=ali.id,
                    share_amount=Decimal("50.00"),
                ),
                SharedExpenseParticipantCreate(
                    contact_id=sara.id,
                    share_amount=Decimal("30.00"),
                ),
            ],
        ),
    )

    assert shared_expense.total_amount == Decimal("120.00")
    assert shared_expense.user_share_amount == Decimal("40.00")
    assert shared_expense.participant_share_amount == Decimal("80.00")
    assert shared_expense.remaining_reimbursement_amount == Decimal("80.00")
    assert shared_expense.status == SharedExpenseStatus.OPEN
    assert len(shared_expense.participants) == 2

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    assert fresh_bank.current_balance == Decimal("880.00")

    expense_transactions = await transaction_service.list_transactions(
        user=user,
        transaction_type=WorkflowTransactionType.EXPENSE,
    )
    assert len(expense_transactions.transactions) == 1
    assert expense_transactions.transactions[0].transaction.id == shared_expense.transaction_id
    assert expense_transactions.transactions[0].splits[0].amount == Decimal("40.00")

    participant = shared_expense.participants[0]
    partial = await people_service.create_reimbursement(
        user=user,
        shared_expense_id=shared_expense.id,
        payload=ReimbursementCreate(
            participant_id=participant.id,
            destination_account_id=bank.id,
            amount=Decimal("25.00"),
            currency="INR",
            paid_on=date(2026, 8, 5),
        ),
    )
    assert partial.amount_reimbursed == Decimal("25.00")
    assert partial.remaining_reimbursement_amount == Decimal("55.00")
    assert partial.status == SharedExpenseStatus.PARTIAL

    detail = await people_service.get_shared_expense_detail(
        user=user,
        shared_expense_id=shared_expense.id,
    )
    assert detail.transaction.id == shared_expense.transaction_id
    assert len(detail.reimbursements) == 1

    paid_first = await people_service.create_reimbursement(
        user=user,
        shared_expense_id=shared_expense.id,
        payload=ReimbursementCreate(
            participant_id=participant.id,
            destination_account_id=bank.id,
            amount=Decimal("25.00"),
            currency="INR",
            paid_on=date(2026, 8, 6),
        ),
    )
    assert paid_first.participants[0].remaining_amount == Decimal("0.00")
    assert paid_first.participants[0].status == SharedExpenseStatus.SETTLED

    second_participant = paid_first.participants[1]
    settled = await people_service.create_reimbursement(
        user=user,
        shared_expense_id=shared_expense.id,
        payload=ReimbursementCreate(
            participant_id=second_participant.id,
            destination_account_id=bank.id,
            amount=Decimal("30.00"),
            currency="INR",
            paid_on=date(2026, 8, 7),
        ),
    )
    assert settled.remaining_reimbursement_amount == Decimal("0.00")
    assert settled.status == SharedExpenseStatus.SETTLED

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    assert fresh_bank.current_balance == Decimal("960.00")
