import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.accounts.models import Account, AccountStatus, AccountType
from app.credit_cards.models import (
    CreditCard,
    CreditCardStatement,
    CreditCardStatus,
    StatementPaymentStatus,
)
from app.goals.models import PlannedExpense, PlannedExpenseStatus
from app.investments.models import SipPlan, SipStatus
from app.ledger.models import Transaction, TransactionEntry, TransactionStatus
from app.people.models import Borrowing, PeopleLedgerStatus, Receivable
from app.recurring.models import (
    RecurringStatus,
    RecurringTransaction,
    Subscription,
    SubscriptionStatus,
)
from app.transactions.models import TransactionSplit

ZERO = Decimal("0.00")


class DashboardRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def active_accounts(self, *, user_id: uuid.UUID) -> list[Account]:
        result = await self.db.scalars(
            select(Account)
            .options(selectinload(Account.institution))
            .where(
                Account.user_id == user_id,
                Account.status == AccountStatus.ACTIVE,
            )
            .order_by(Account.name.asc())
        )
        return list(result)

    async def active_credit_cards(self, *, user_id: uuid.UUID) -> list[CreditCard]:
        result = await self.db.scalars(
            select(CreditCard)
            .options(selectinload(CreditCard.account))
            .where(CreditCard.user_id == user_id, CreditCard.status == CreditCardStatus.ACTIVE)
        )
        return list(result)

    async def open_receivables(self, *, user_id: uuid.UUID) -> list[Receivable]:
        result = await self.db.scalars(
            select(Receivable).where(
                Receivable.user_id == user_id,
                Receivable.status.in_([PeopleLedgerStatus.OPEN, PeopleLedgerStatus.PARTIAL]),
            )
        )
        return list(result)

    async def open_borrowings(self, *, user_id: uuid.UUID) -> list[Borrowing]:
        result = await self.db.scalars(
            select(Borrowing).where(
                Borrowing.user_id == user_id,
                Borrowing.status.in_([PeopleLedgerStatus.OPEN, PeopleLedgerStatus.PARTIAL]),
            )
        )
        return list(result)

    async def transaction_splits_for_period(
        self,
        *,
        user_id: uuid.UUID,
        start_date: date,
        end_date: date,
    ) -> list[TransactionSplit]:
        result = await self.db.scalars(
            select(TransactionSplit)
            .join(Transaction, Transaction.id == TransactionSplit.transaction_id)
            .where(
                TransactionSplit.user_id == user_id,
                Transaction.status == TransactionStatus.POSTED,
                Transaction.transaction_date >= start_date,
                Transaction.transaction_date <= end_date,
            )
        )
        return list(result)

    async def recent_transactions(
        self, *, user_id: uuid.UUID, limit: int = 10
    ) -> list[Transaction]:
        result = await self.db.scalars(
            select(Transaction)
            .options(
                selectinload(Transaction.entries)
                .selectinload(TransactionEntry.account)
                .selectinload(Account.institution)
            )
            .where(Transaction.user_id == user_id)
            .order_by(Transaction.transaction_date.desc(), Transaction.created_at.desc())
            .limit(limit)
        )
        return list(result.unique())

    async def upcoming_recurring(
        self, *, user_id: uuid.UUID, today: date, horizon: date
    ) -> list[RecurringTransaction]:
        result = await self.db.scalars(
            select(RecurringTransaction).where(
                RecurringTransaction.user_id == user_id,
                RecurringTransaction.status == RecurringStatus.ACTIVE,
                RecurringTransaction.next_due_date.is_not(None),
                RecurringTransaction.next_due_date >= today,
                RecurringTransaction.next_due_date <= horizon,
            )
        )
        return list(result)

    async def upcoming_subscriptions(
        self, *, user_id: uuid.UUID, today: date, horizon: date
    ) -> list[Subscription]:
        result = await self.db.scalars(
            select(Subscription).where(
                Subscription.user_id == user_id,
                Subscription.status == SubscriptionStatus.ACTIVE,
                Subscription.next_due_date >= today,
                Subscription.next_due_date <= horizon,
            )
        )
        return list(result)

    async def upcoming_credit_card_statements(
        self, *, user_id: uuid.UUID, today: date, horizon: date
    ) -> list[CreditCardStatement]:
        result = await self.db.scalars(
            select(CreditCardStatement)
            .options(selectinload(CreditCardStatement.credit_card))
            .where(
                CreditCardStatement.user_id == user_id,
                CreditCardStatement.payment_status.in_(
                    [StatementPaymentStatus.UNPAID, StatementPaymentStatus.PARTIAL]
                ),
                CreditCardStatement.due_date >= today,
                CreditCardStatement.due_date <= horizon,
            )
        )
        return list(result)

    async def upcoming_planned_expenses(
        self, *, user_id: uuid.UUID, today: date, horizon: date
    ) -> list[PlannedExpense]:
        result = await self.db.scalars(
            select(PlannedExpense).where(
                PlannedExpense.user_id == user_id,
                PlannedExpense.status == PlannedExpenseStatus.PLANNED,
                PlannedExpense.expected_date >= today,
                PlannedExpense.expected_date <= horizon,
            )
        )
        return list(result)

    async def upcoming_sips(
        self, *, user_id: uuid.UUID, today: date, horizon: date
    ) -> list[SipPlan]:
        result = await self.db.scalars(
            select(SipPlan).where(
                SipPlan.user_id == user_id,
                SipPlan.status == SipStatus.ACTIVE,
                SipPlan.next_due_date >= today,
                SipPlan.next_due_date <= horizon,
            )
        )
        return list(result)


def account_balance(account: Account) -> Decimal:
    return (
        account.available_balance
        if account.available_balance is not None
        else account.current_balance
    )


def account_total(accounts: list[Account], account_types: set[AccountType]) -> Decimal:
    total = ZERO
    for account in accounts:
        if account.account_type in account_types:
            total += account_balance(account)
    return total
