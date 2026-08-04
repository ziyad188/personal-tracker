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
from app.transactions.models import CategoryType, WorkflowTransactionType
from app.transactions.schemas import (
    CategoryCreate,
    CategoryUpdate,
    ExpenseCreate,
    ExpenseSplitCreate,
    IncomeCreate,
    MerchantCreate,
    RefundCreate,
    TransferCreate,
)
from app.transactions.service import TransactionWorkflowService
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


async def create_account(session: AsyncSession, user, name: str, account_type: AccountType):
    return await AccountService(session).create_account(
        user=user,
        payload=AccountCreate(
            name=name,
            account_type=account_type,
            currency="INR",
            current_balance=Decimal("0.00"),
            available_balance=Decimal("0.00"),
        ),
    )


@pytest.mark.asyncio
async def test_category_and_merchant_crud_is_user_owned(session: AsyncSession) -> None:
    user = await create_owner(session)
    other_user = await create_owner(session, "other@example.com")
    service = TransactionWorkflowService(session)

    category = await service.create_category(
        user=user,
        payload=CategoryCreate(name="Groceries", category_type=CategoryType.EXPENSE),
    )
    merchant = await service.create_merchant(
        user=user,
        payload=MerchantCreate(name="Local Market"),
    )

    updated_category = await service.update_category(
        user=user,
        category_id=category.id,
        payload=CategoryUpdate(name="Food"),
    )
    assert updated_category.name == "Food"
    assert merchant.name == "Local Market"

    with pytest.raises(HTTPException):
        await service.get_category(user=other_user, category_id=category.id)

    deactivated = await service.deactivate_merchant(user=user, merchant_id=merchant.id)
    assert not deactivated.is_active


@pytest.mark.asyncio
async def test_income_expense_transfer_refund_and_reversal_update_balances(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Bank", AccountType.BANK)
    cash = await create_account(session, user, "Cash", AccountType.CASH)
    service = TransactionWorkflowService(session)
    salary = await service.create_category(
        user=user,
        payload=CategoryCreate(name="Salary", category_type=CategoryType.INCOME),
    )
    food = await service.create_category(
        user=user,
        payload=CategoryCreate(name="Food", category_type=CategoryType.EXPENSE),
    )
    transport = await service.create_category(
        user=user,
        payload=CategoryCreate(name="Transport", category_type=CategoryType.EXPENSE),
    )
    merchant = await service.create_merchant(
        user=user,
        payload=MerchantCreate(name="Corner Shop"),
    )

    income = await service.create_income(
        user=user,
        payload=IncomeCreate(
            account_id=bank.id,
            amount=Decimal("1000.00"),
            currency="INR",
            transaction_date=date(2026, 8, 4),
            description="Salary",
            category_id=salary.id,
            tags=["salary"],
        ),
    )
    assert income.splits[0].split_type == WorkflowTransactionType.INCOME

    expense = await service.create_expense(
        user=user,
        payload=ExpenseCreate(
            account_id=bank.id,
            amount=Decimal("125.00"),
            currency="INR",
            transaction_date=date(2026, 8, 4),
            description="Groceries and taxi",
            merchant_id=merchant.id,
            splits=[
                ExpenseSplitCreate(category_id=food.id, amount=Decimal("90.00")),
                ExpenseSplitCreate(category_id=transport.id, amount=Decimal("35.00")),
            ],
            tags=["errands"],
        ),
    )
    assert len(expense.splits) == 2

    transfer = await service.create_transfer(
        user=user,
        payload=TransferCreate(
            source_account_id=bank.id,
            destination_account_id=cash.id,
            amount=Decimal("50.00"),
            currency="INR",
            transaction_date=date(2026, 8, 4),
            description="ATM cash",
        ),
    )
    assert transfer.splits[0].split_type == WorkflowTransactionType.TRANSFER

    refund = await service.create_refund(
        user=user,
        payload=RefundCreate(
            account_id=bank.id,
            amount=Decimal("25.00"),
            currency="INR",
            transaction_date=date(2026, 8, 5),
            description="Grocery refund",
            category_id=food.id,
            merchant_id=merchant.id,
        ),
    )
    assert refund.splits[0].split_type == WorkflowTransactionType.REFUND

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    fresh_cash = await AccountService(session).get_account(user=user, account_id=cash.id)
    assert fresh_bank.current_balance == Decimal("850.00")
    assert fresh_cash.current_balance == Decimal("50.00")

    listed = await service.list_transactions(
        user=user, transaction_type=WorkflowTransactionType.EXPENSE
    )
    assert [item.transaction.id for item in listed.transactions] == [expense.transaction.id]

    reversed_transfer = await service.reverse_transaction(
        user=user, transaction_id=transfer.transaction.id
    )
    assert reversed_transfer.transaction.transaction_type.name == "REVERSAL"

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    fresh_cash = await AccountService(session).get_account(user=user, account_id=cash.id)
    assert fresh_bank.current_balance == Decimal("900.00")
    assert fresh_cash.current_balance == Decimal("0.00")


@pytest.mark.asyncio
async def test_split_expense_must_equal_transaction_amount(session: AsyncSession) -> None:
    user = await create_owner(session)
    bank = await create_account(session, user, "Bank", AccountType.BANK)
    service = TransactionWorkflowService(session)
    food = await service.create_category(
        user=user,
        payload=CategoryCreate(name="Food", category_type=CategoryType.EXPENSE),
    )

    with pytest.raises(ValueError):
        ExpenseCreate(
            account_id=bank.id,
            amount=Decimal("100.00"),
            currency="INR",
            transaction_date=date(2026, 8, 4),
            description="Bad split",
            splits=[ExpenseSplitCreate(category_id=food.id, amount=Decimal("90.00"))],
        )
