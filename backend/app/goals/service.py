import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import Account, AccountStatus
from app.accounts.repository import AccountRepository
from app.accounts.schemas import AccountRead
from app.auth.models import AuditLog, User
from app.auth.repository import AuthRepository
from app.auth.security import utc_now
from app.goals.models import (
    FinancialGoal,
    GoalAccount,
    GoalContribution,
    GoalStatus,
    PlannedExpense,
    PlannedExpenseStatus,
)
from app.goals.repository import GoalRepository
from app.goals.schemas import (
    EmergencyFundRead,
    GoalAccountRead,
    GoalContributionCreate,
    GoalContributionRead,
    GoalCreate,
    GoalProgressRead,
    GoalRead,
    GoalUpdate,
    PlannedExpenseCreate,
    PlannedExpenseRead,
    PlannedExpenseUpdate,
)

ZERO = Decimal("0.00")
HUNDRED = Decimal("100.00")


class GoalService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = GoalRepository(db)
        self.account_repository = AccountRepository(db)
        self.auth_repository = AuthRepository(db)

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        try:
            yield
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

    async def create_goal(self, *, user: User, payload: GoalCreate) -> GoalRead:
        async with self.transaction():
            goal = FinancialGoal(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                goal_type=payload.goal_type,
                target_amount=payload.target_amount,
                current_amount=payload.current_amount,
                currency=payload.currency,
                target_date=payload.target_date,
                monthly_contribution=payload.monthly_contribution,
                priority=payload.priority,
                include_linked_balances=payload.include_linked_balances,
                notes=payload.notes,
            )
            await self._replace_goal_accounts(
                user=user,
                goal=goal,
                account_ids=payload.linked_account_ids,
            )
            created = await self.repository.create_goal(goal)
            await self._audit(user_id=user.id, action="goals.created", resource_id=created.id)
            return await self._read_goal(created)

    async def list_goals(self, *, user: User) -> list[GoalRead]:
        goals = await self.repository.list_goals(user_id=user.id)
        return [await self._read_goal(goal) for goal in goals]

    async def get_goal(self, *, user: User, goal_id: uuid.UUID) -> GoalRead:
        goal = await self._get_goal(user=user, goal_id=goal_id)
        return await self._read_goal(goal)

    async def update_goal(
        self,
        *,
        user: User,
        goal_id: uuid.UUID,
        payload: GoalUpdate,
    ) -> GoalRead:
        async with self.transaction():
            goal = await self._get_goal(user=user, goal_id=goal_id)
            update_data = payload.model_dump(exclude_unset=True)
            for field in (
                "name",
                "target_amount",
                "current_amount",
                "target_date",
                "monthly_contribution",
                "priority",
                "status",
                "include_linked_balances",
                "notes",
            ):
                if field in update_data:
                    value = update_data[field]
                    setattr(goal, field, value.strip() if isinstance(value, str) else value)
            if payload.linked_account_ids is not None:
                await self._replace_goal_accounts(
                    user=user,
                    goal=goal,
                    account_ids=payload.linked_account_ids,
                )
            goal.updated_by = user.id
            await self._audit(user_id=user.id, action="goals.updated", resource_id=goal.id)
            await self.db.flush()
            return await self._read_goal(await self.repository.reload_goal(goal.id))

    async def delete_goal(self, *, user: User, goal_id: uuid.UUID) -> GoalRead:
        async with self.transaction():
            goal = await self._get_goal(user=user, goal_id=goal_id)
            goal.status = GoalStatus.CANCELLED
            goal.updated_by = user.id
            await self._audit(user_id=user.id, action="goals.cancelled", resource_id=goal.id)
            await self.db.flush()
            return await self._read_goal(goal)

    async def add_contribution(
        self,
        *,
        user: User,
        goal_id: uuid.UUID,
        payload: GoalContributionCreate,
    ) -> GoalRead:
        async with self.transaction():
            goal = await self._get_goal(user=user, goal_id=goal_id)
            if payload.currency != goal.currency:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Contribution currency must match goal currency",
                )
            account = None
            if payload.account_id is not None:
                account = await self._get_account(user=user, account_id=payload.account_id)
                if account.currency != goal.currency:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Contribution account currency must match goal currency",
                    )
            contribution = GoalContribution(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                goal_id=goal.id,
                account_id=account.id if account else None,
                contribution_date=payload.contribution_date,
                amount=payload.amount,
                currency=payload.currency,
                notes=payload.notes,
            )
            await self.repository.create_contribution(contribution)
            goal.contributions.append(contribution)
            goal.current_amount += payload.amount
            goal.updated_by = user.id
            if goal.current_amount >= goal.target_amount:
                goal.status = GoalStatus.COMPLETED
            await self._audit(
                user_id=user.id,
                action="goals.contribution_created",
                resource_id=goal.id,
            )
            await self.db.flush()
            return await self._read_goal(await self.repository.reload_goal(goal.id))

    async def get_progress(self, *, user: User, goal_id: uuid.UUID) -> GoalProgressRead:
        goal = await self._get_goal(user=user, goal_id=goal_id)
        return self._progress(goal)

    async def create_planned_expense(
        self, *, user: User, payload: PlannedExpenseCreate
    ) -> PlannedExpenseRead:
        async with self.transaction():
            account = None
            if payload.linked_account_id is not None:
                account = await self._get_account(user=user, account_id=payload.linked_account_id)
                if account.currency != payload.currency:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Linked account currency must match planned expense currency",
                    )
            expense = PlannedExpense(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                expected_amount=payload.expected_amount,
                saved_amount=payload.saved_amount,
                currency=payload.currency,
                expected_date=payload.expected_date,
                priority=payload.priority,
                linked_account_id=account.id if account else None,
                monthly_allocation=payload.monthly_allocation,
                include_in_safe_to_spend=payload.include_in_safe_to_spend,
                notes=payload.notes,
            )
            created = await self.repository.create_planned_expense(expense)
            await self._audit(
                user_id=user.id,
                action="planned_expenses.created",
                resource_id=created.id,
            )
            return self._read_planned_expense(created)

    async def list_planned_expenses(self, *, user: User) -> list[PlannedExpenseRead]:
        expenses = await self.repository.list_planned_expenses(user_id=user.id)
        return [self._read_planned_expense(expense) for expense in expenses]

    async def get_planned_expense(self, *, user: User, expense_id: uuid.UUID) -> PlannedExpenseRead:
        expense = await self._get_planned_expense(user=user, expense_id=expense_id)
        return self._read_planned_expense(expense)

    async def update_planned_expense(
        self,
        *,
        user: User,
        expense_id: uuid.UUID,
        payload: PlannedExpenseUpdate,
    ) -> PlannedExpenseRead:
        async with self.transaction():
            expense = await self._get_planned_expense(user=user, expense_id=expense_id)
            update_data = payload.model_dump(exclude_unset=True)
            if payload.linked_account_id is not None:
                account = await self._get_account(user=user, account_id=payload.linked_account_id)
                expense.linked_account_id = account.id
            for field in (
                "name",
                "expected_amount",
                "saved_amount",
                "expected_date",
                "priority",
                "monthly_allocation",
                "include_in_safe_to_spend",
                "status",
                "notes",
            ):
                if field in update_data:
                    value = update_data[field]
                    setattr(expense, field, value.strip() if isinstance(value, str) else value)
            if expense.saved_amount > expense.expected_amount:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Saved amount cannot exceed expected amount",
                )
            expense.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="planned_expenses.updated",
                resource_id=expense.id,
            )
            await self.db.flush()
            return self._read_planned_expense(
                await self.repository.reload_planned_expense(expense.id)
            )

    async def delete_planned_expense(
        self, *, user: User, expense_id: uuid.UUID
    ) -> PlannedExpenseRead:
        async with self.transaction():
            expense = await self._get_planned_expense(user=user, expense_id=expense_id)
            expense.status = PlannedExpenseStatus.CANCELLED
            expense.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="planned_expenses.cancelled",
                resource_id=expense.id,
            )
            await self.db.flush()
            return self._read_planned_expense(expense)

    async def emergency_fund(
        self,
        *,
        user: User,
        monthly_essential_expense: Decimal | None = None,
    ) -> EmergencyFundRead:
        goal = await self.repository.get_active_emergency_goal(user_id=user.id)
        if goal is None:
            expense = monthly_essential_expense or ZERO
            return EmergencyFundRead(
                currency="INR",
                target_amount=ZERO,
                current_amount=ZERO,
                linked_balance_amount=ZERO,
                monthly_essential_expense=expense,
                months_covered=ZERO,
                progress_percent=ZERO,
                goal=None,
            )
        progress = self._progress(goal)
        expense = monthly_essential_expense if monthly_essential_expense is not None else ZERO
        months_covered = progress.current_amount / expense if expense > ZERO else ZERO
        return EmergencyFundRead(
            currency=goal.currency,
            target_amount=goal.target_amount,
            current_amount=progress.current_amount,
            linked_balance_amount=progress.linked_balance_amount,
            monthly_essential_expense=expense,
            months_covered=months_covered,
            progress_percent=progress.progress_percent,
            goal=await self._read_goal(goal),
        )

    async def _replace_goal_accounts(
        self,
        *,
        user: User,
        goal: FinancialGoal,
        account_ids: list[uuid.UUID],
    ) -> None:
        goal.accounts.clear()
        seen: set[uuid.UUID] = set()
        for account_id in account_ids:
            if account_id in seen:
                continue
            seen.add(account_id)
            account = await self._get_account(user=user, account_id=account_id)
            goal.accounts.append(
                GoalAccount(
                    user_id=user.id,
                    created_by=user.id,
                    updated_by=user.id,
                    account_id=account.id,
                )
            )

    async def _get_goal(self, *, user: User, goal_id: uuid.UUID) -> FinancialGoal:
        goal = await self.repository.get_goal(goal_id)
        if goal is None or goal.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found")
        return goal

    async def _get_planned_expense(self, *, user: User, expense_id: uuid.UUID) -> PlannedExpense:
        expense = await self.repository.get_planned_expense(expense_id)
        if expense is None or expense.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Planned expense not found",
            )
        return expense

    async def _get_account(self, *, user: User, account_id: uuid.UUID) -> Account:
        account = await self.account_repository.get_account(account_id)
        if account is None or account.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Account not found")
        if account.status == AccountStatus.ARCHIVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Account is archived",
            )
        return account

    async def _read_goal(self, goal: FinancialGoal) -> GoalRead:
        progress = self._progress(goal)
        return GoalRead(
            id=goal.id,
            name=goal.name,
            goal_type=goal.goal_type,
            target_amount=goal.target_amount,
            current_amount=goal.current_amount,
            currency=goal.currency,
            target_date=goal.target_date,
            monthly_contribution=goal.monthly_contribution,
            priority=goal.priority,
            status=goal.status,
            include_linked_balances=goal.include_linked_balances,
            notes=goal.notes,
            linked_accounts=[GoalAccountRead.model_validate(item) for item in goal.accounts],
            contributions=[
                GoalContributionRead.model_validate(item) for item in goal.contributions
            ],
            progress=progress,
            created_at=goal.created_at,
            updated_at=goal.updated_at,
        )

    def _progress(self, goal: FinancialGoal) -> GoalProgressRead:
        contribution_amount = sum((item.amount for item in goal.contributions), ZERO)
        linked_balance_amount = ZERO
        if goal.include_linked_balances:
            for item in goal.accounts:
                if (
                    item.account.currency == goal.currency
                    and item.account.status == AccountStatus.ACTIVE
                ):
                    linked_balance_amount += (
                        item.account.available_balance or item.account.current_balance
                    )
        current_amount = goal.current_amount + linked_balance_amount
        remaining_amount = max(goal.target_amount - current_amount, ZERO)
        progress_percent = percent(current_amount, goal.target_amount)
        months_remaining = months_until(goal.target_date, utc_now().date())
        required_monthly = (
            remaining_amount / Decimal(months_remaining)
            if months_remaining > 0 and remaining_amount > ZERO
            else ZERO
        )
        estimated_completion_date = estimate_completion_date(
            current_amount=current_amount,
            target_amount=goal.target_amount,
            monthly_contribution=goal.monthly_contribution,
        )
        return GoalProgressRead(
            goal_id=goal.id,
            currency=goal.currency,
            target_amount=goal.target_amount,
            manual_current_amount=goal.current_amount,
            contribution_amount=contribution_amount,
            linked_balance_amount=linked_balance_amount,
            current_amount=current_amount,
            remaining_amount=remaining_amount,
            progress_percent=progress_percent,
            required_monthly_contribution=required_monthly,
            planned_monthly_contribution=goal.monthly_contribution,
            months_remaining=months_remaining,
            estimated_completion_date=estimated_completion_date,
            is_on_track=remaining_amount == ZERO or goal.monthly_contribution >= required_monthly,
        )

    def _read_planned_expense(self, expense: PlannedExpense) -> PlannedExpenseRead:
        return PlannedExpenseRead(
            id=expense.id,
            name=expense.name,
            expected_amount=expense.expected_amount,
            saved_amount=expense.saved_amount,
            remaining_amount=max(expense.expected_amount - expense.saved_amount, ZERO),
            currency=expense.currency,
            expected_date=expense.expected_date,
            priority=expense.priority,
            linked_account_id=expense.linked_account_id,
            linked_account=(
                AccountRead.model_validate(expense.linked_account)
                if expense.linked_account
                else None
            ),
            monthly_allocation=expense.monthly_allocation,
            include_in_safe_to_spend=expense.include_in_safe_to_spend,
            status=expense.status,
            notes=expense.notes,
            created_at=expense.created_at,
            updated_at=expense.updated_at,
        )

    async def _audit(
        self,
        *,
        user_id: uuid.UUID,
        action: str,
        resource_id: uuid.UUID,
    ) -> AuditLog:
        return await self.auth_repository.create_audit_log(
            action=action,
            resource_type="goal",
            user_id=user_id,
            resource_id=resource_id,
        )


def percent(value: Decimal, total: Decimal) -> Decimal:
    if total <= ZERO:
        return ZERO
    return min((value / total) * HUNDRED, HUNDRED)


def months_until(target_date: date, today: date) -> int:
    if target_date <= today:
        return 0
    months = (target_date.year - today.year) * 12 + target_date.month - today.month
    if target_date.day > today.day:
        months += 1
    return max(months, 1)


def estimate_completion_date(
    *,
    current_amount: Decimal,
    target_amount: Decimal,
    monthly_contribution: Decimal,
) -> date | None:
    if current_amount >= target_amount:
        return utc_now().date()
    if monthly_contribution <= ZERO:
        return None
    remaining = target_amount - current_amount
    months = int((remaining / monthly_contribution).to_integral_value(rounding="ROUND_CEILING"))
    return add_months(utc_now().date(), months)


def add_months(value: date, months: int) -> date:
    import calendar

    month = value.month - 1 + months
    year = value.year + month // 12
    month = month % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return value.replace(year=year, month=month, day=day)
