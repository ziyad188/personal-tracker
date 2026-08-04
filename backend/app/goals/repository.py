import uuid
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.accounts.models import Account
from app.goals.models import (
    FinancialGoal,
    GoalAccount,
    GoalContribution,
    GoalStatus,
    GoalType,
    PlannedExpense,
    PlannedExpenseStatus,
)


class GoalRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_goal(self, goal: FinancialGoal) -> FinancialGoal:
        self.db.add(goal)
        await self.db.flush()
        return await self.reload_goal(goal.id)

    async def get_goal(self, goal_id: uuid.UUID) -> FinancialGoal | None:
        result = await self.db.scalars(
            select(FinancialGoal)
            .options(
                selectinload(FinancialGoal.accounts)
                .selectinload(GoalAccount.account)
                .selectinload(Account.institution),
                selectinload(FinancialGoal.contributions)
                .selectinload(GoalContribution.account)
                .selectinload(Account.institution),
            )
            .where(FinancialGoal.id == goal_id)
        )
        return result.first()

    async def reload_goal(self, goal_id: uuid.UUID) -> FinancialGoal:
        goal = await self.get_goal(goal_id)
        if goal is None:
            raise RuntimeError("Goal reload failed")
        return goal

    async def list_goals(self, *, user_id: uuid.UUID) -> list[FinancialGoal]:
        result = await self.db.scalars(
            select(FinancialGoal)
            .options(
                selectinload(FinancialGoal.accounts)
                .selectinload(GoalAccount.account)
                .selectinload(Account.institution),
                selectinload(FinancialGoal.contributions)
                .selectinload(GoalContribution.account)
                .selectinload(Account.institution),
            )
            .where(FinancialGoal.user_id == user_id)
            .order_by(FinancialGoal.status.asc(), FinancialGoal.priority.asc())
        )
        return list(result)

    async def get_active_emergency_goal(self, *, user_id: uuid.UUID) -> FinancialGoal | None:
        result = await self.db.scalars(
            select(FinancialGoal)
            .options(
                selectinload(FinancialGoal.accounts)
                .selectinload(GoalAccount.account)
                .selectinload(Account.institution),
                selectinload(FinancialGoal.contributions)
                .selectinload(GoalContribution.account)
                .selectinload(Account.institution),
            )
            .where(
                FinancialGoal.user_id == user_id,
                FinancialGoal.goal_type == GoalType.EMERGENCY_FUND,
                FinancialGoal.status == GoalStatus.ACTIVE,
            )
            .order_by(FinancialGoal.priority.asc(), FinancialGoal.created_at.asc())
            .limit(1)
        )
        return result.first()

    async def create_contribution(self, contribution: GoalContribution) -> GoalContribution:
        self.db.add(contribution)
        await self.db.flush()
        return contribution

    async def create_planned_expense(self, expense: PlannedExpense) -> PlannedExpense:
        self.db.add(expense)
        await self.db.flush()
        return await self.reload_planned_expense(expense.id)

    async def get_planned_expense(self, expense_id: uuid.UUID) -> PlannedExpense | None:
        result = await self.db.scalars(
            select(PlannedExpense)
            .options(selectinload(PlannedExpense.linked_account).selectinload(Account.institution))
            .where(PlannedExpense.id == expense_id)
        )
        return result.first()

    async def reload_planned_expense(self, expense_id: uuid.UUID) -> PlannedExpense:
        expense = await self.get_planned_expense(expense_id)
        if expense is None:
            raise RuntimeError("Planned expense reload failed")
        return expense

    async def list_planned_expenses(self, *, user_id: uuid.UUID) -> list[PlannedExpense]:
        result = await self.db.scalars(
            select(PlannedExpense)
            .options(selectinload(PlannedExpense.linked_account).selectinload(Account.institution))
            .where(PlannedExpense.user_id == user_id)
            .order_by(PlannedExpense.status.asc(), PlannedExpense.expected_date.asc())
        )
        return list(result)

    async def safe_to_spend_reserve(self, *, user_id: uuid.UUID, currency: str) -> Decimal:
        result = await self.db.scalars(
            select(PlannedExpense).where(
                PlannedExpense.user_id == user_id,
                PlannedExpense.currency == currency,
                PlannedExpense.include_in_safe_to_spend.is_(True),
                PlannedExpense.status == PlannedExpenseStatus.PLANNED,
            )
        )
        total = Decimal("0.00")
        for expense in result:
            total += max(expense.expected_amount - expense.saved_amount, Decimal("0.00"))
        return total
