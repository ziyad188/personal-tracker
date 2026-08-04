import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.accounts.models import Account, AccountStatus
from app.budgets.models import Budget, BudgetCategory
from app.ledger.models import Transaction, TransactionStatus
from app.transactions.models import TransactionSplit, WorkflowTransactionType


class BudgetRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_budget(self, budget: Budget) -> Budget:
        self.db.add(budget)
        await self.db.flush()
        return budget

    async def get_budget(self, budget_id: uuid.UUID) -> Budget | None:
        result = await self.db.scalars(
            select(Budget)
            .options(
                selectinload(Budget.categories).selectinload(BudgetCategory.category),
                selectinload(Budget.alerts),
                selectinload(Budget.periods),
            )
            .where(Budget.id == budget_id)
        )
        return result.first()

    async def list_budgets(self, *, user_id: uuid.UUID) -> list[Budget]:
        result = await self.db.scalars(
            select(Budget)
            .options(
                selectinload(Budget.categories).selectinload(BudgetCategory.category),
                selectinload(Budget.alerts),
                selectinload(Budget.periods),
            )
            .where(Budget.user_id == user_id)
            .order_by(Budget.start_date.desc(), Budget.created_at.desc())
        )
        return list(result)

    async def get_current_budget(self, *, user_id: uuid.UUID, today: date) -> Budget | None:
        result = await self.db.scalars(
            select(Budget)
            .options(
                selectinload(Budget.categories).selectinload(BudgetCategory.category),
                selectinload(Budget.alerts),
                selectinload(Budget.periods),
            )
            .where(
                Budget.user_id == user_id,
                Budget.is_active.is_(True),
                Budget.start_date <= today,
                Budget.end_date >= today,
            )
            .order_by(Budget.start_date.desc())
            .limit(1)
        )
        return result.first()

    async def list_budget_splits(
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
                TransactionSplit.split_type.in_(
                    [WorkflowTransactionType.EXPENSE, WorkflowTransactionType.REFUND]
                ),
            )
        )
        return list(result)

    async def spendable_balance(self, *, user_id: uuid.UUID, currency: str) -> Decimal:
        result = await self.db.scalars(
            select(Account).where(
                Account.user_id == user_id,
                Account.status == AccountStatus.ACTIVE,
                Account.currency == currency,
                Account.include_in_safe_to_spend.is_(True),
            )
        )
        total = Decimal("0.00")
        for account in result:
            total += account.available_balance or account.current_balance
        return total
