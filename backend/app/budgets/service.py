import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import AuditLog, User
from app.auth.repository import AuthRepository
from app.auth.security import utc_now
from app.budgets.models import (
    Budget,
    BudgetAlert,
    BudgetAlertStatus,
    BudgetCategory,
    BudgetPeriod,
)
from app.budgets.repository import BudgetRepository
from app.budgets.schemas import (
    BudgetAlertRead,
    BudgetCategoryRead,
    BudgetCreate,
    BudgetRead,
    BudgetUpdate,
    SafeToSpendRead,
)
from app.goals.repository import GoalRepository
from app.transactions.models import CategoryType, TransactionSplit, WorkflowTransactionType
from app.transactions.repository import TransactionWorkflowRepository
from app.transactions.schemas import CategoryRead

ZERO = Decimal("0.00")


class BudgetService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = BudgetRepository(db)
        self.transaction_repository = TransactionWorkflowRepository(db)
        self.goal_repository = GoalRepository(db)
        self.auth_repository = AuthRepository(db)

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        try:
            yield
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

    async def create_budget(self, *, user: User, payload: BudgetCreate) -> BudgetRead:
        async with self.transaction():
            budget = Budget(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                currency=payload.currency,
                period_type=payload.period_type,
                start_date=payload.start_date,
                end_date=payload.end_date,
                amount=payload.amount,
                reserved_emergency_amount=payload.reserved_emergency_amount,
                notes=payload.notes,
            )
            budget.periods.append(
                BudgetPeriod(
                    user_id=user.id,
                    created_by=user.id,
                    updated_by=user.id,
                    start_date=payload.start_date,
                    end_date=payload.end_date,
                    budgeted_amount=payload.amount,
                )
            )
            seen_categories: set[uuid.UUID] = set()
            for item in payload.categories:
                if item.category_id in seen_categories:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Budget categories must be unique",
                    )
                seen_categories.add(item.category_id)
                category = await self.transaction_repository.get_category(item.category_id)
                if (
                    not category
                    or category.user_id != user.id
                    or not category.is_active
                    or category.category_type != CategoryType.EXPENSE
                ):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Expense category not found",
                    )
                budget.categories.append(
                    BudgetCategory(
                        user_id=user.id,
                        created_by=user.id,
                        updated_by=user.id,
                        category_id=category.id,
                        amount=item.amount,
                    )
                )
            for threshold in sorted(set(payload.alert_thresholds)):
                if threshold <= ZERO:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Alert thresholds must be positive",
                    )
                budget.alerts.append(
                    BudgetAlert(
                        user_id=user.id,
                        created_by=user.id,
                        updated_by=user.id,
                        threshold_percent=threshold,
                    )
                )
            await self.repository.create_budget(budget)
            await self._audit(user_id=user.id, action="budgets.created", resource_id=budget.id)
            await self.db.flush()
            reloaded = await self._get_budget(user=user, budget_id=budget.id)
            return await self._read_budget(user=user, budget=reloaded)

    async def list_budgets(self, *, user: User) -> list[BudgetRead]:
        budgets = await self.repository.list_budgets(user_id=user.id)
        return [await self._read_budget(user=user, budget=budget) for budget in budgets]

    async def get_current_budget(self, *, user: User) -> BudgetRead | None:
        budget = await self.repository.get_current_budget(user_id=user.id, today=utc_now().date())
        if budget is None:
            return None
        return await self._read_budget(user=user, budget=budget)

    async def get_budget(self, *, user: User, budget_id: uuid.UUID) -> BudgetRead:
        budget = await self._get_budget(user=user, budget_id=budget_id)
        return await self._read_budget(user=user, budget=budget)

    async def update_budget(
        self,
        *,
        user: User,
        budget_id: uuid.UUID,
        payload: BudgetUpdate,
    ) -> BudgetRead:
        async with self.transaction():
            budget = await self._get_budget(user=user, budget_id=budget_id)
            update_data = payload.model_dump(exclude_unset=True)
            for field in (
                "name",
                "end_date",
                "amount",
                "reserved_emergency_amount",
                "is_active",
                "notes",
            ):
                if field in update_data:
                    value = update_data[field]
                    setattr(budget, field, value.strip() if field == "name" and value else value)
            if budget.start_date > budget.end_date:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Budget start date must be before end date",
                )
            for period in budget.periods:
                period.end_date = budget.end_date
                period.budgeted_amount = budget.amount
                period.updated_by = user.id
            budget.updated_by = user.id
            await self._audit(user_id=user.id, action="budgets.updated", resource_id=budget.id)
            await self.db.flush()
            return await self._read_budget(user=user, budget=budget)

    async def safe_to_spend(self, *, user: User) -> SafeToSpendRead:
        budget = await self.repository.get_current_budget(user_id=user.id, today=utc_now().date())
        if budget is None:
            spendable = await self.repository.spendable_balance(user_id=user.id, currency="INR")
            planned_reserve = await self.goal_repository.safe_to_spend_reserve(
                user_id=user.id,
                currency="INR",
            )
            return SafeToSpendRead(
                currency="INR",
                spendable_balance=spendable,
                reserved_emergency_amount=ZERO,
                planned_expense_reserve_amount=planned_reserve,
                budget_remaining_amount=ZERO,
                safe_to_spend=max(spendable - planned_reserve, ZERO),
                budget=None,
            )
        budget_read = await self._read_budget(user=user, budget=budget)
        spendable = await self.repository.spendable_balance(
            user_id=user.id,
            currency=budget.currency,
        )
        planned_reserve = await self.goal_repository.safe_to_spend_reserve(
            user_id=user.id,
            currency=budget.currency,
        )
        budget_remaining = max(budget_read.remaining_amount, ZERO)
        safe = spendable - budget.reserved_emergency_amount - budget_remaining - planned_reserve
        return SafeToSpendRead(
            currency=budget.currency,
            spendable_balance=spendable,
            reserved_emergency_amount=budget.reserved_emergency_amount,
            planned_expense_reserve_amount=planned_reserve,
            budget_remaining_amount=budget_remaining,
            safe_to_spend=max(safe, ZERO),
            budget=budget_read,
        )

    async def _get_budget(self, *, user: User, budget_id: uuid.UUID) -> Budget:
        budget = await self.repository.get_budget(budget_id)
        if not budget or budget.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Budget not found")
        return budget

    async def _read_budget(self, *, user: User, budget: Budget) -> BudgetRead:
        splits = await self.repository.list_budget_splits(
            user_id=user.id,
            start_date=budget.start_date,
            end_date=budget.end_date,
        )
        spent, refunded = split_totals(splits)
        net_usage = max(spent - refunded, ZERO)
        remaining = budget.amount - net_usage
        usage_percent = percent(net_usage, budget.amount)
        forecast = forecast_amount(net_usage, budget.start_date, budget.end_date, utc_now().date())
        category_usage = category_totals(splits)
        alerts = [self._read_alert(alert, usage_percent) for alert in budget.alerts]
        return BudgetRead(
            id=budget.id,
            name=budget.name,
            currency=budget.currency,
            period_type=budget.period_type,
            start_date=budget.start_date,
            end_date=budget.end_date,
            amount=budget.amount,
            spent_amount=spent,
            refunded_amount=refunded,
            net_usage_amount=net_usage,
            remaining_amount=remaining,
            usage_percent=usage_percent,
            forecast_amount=forecast,
            reserved_emergency_amount=budget.reserved_emergency_amount,
            is_active=budget.is_active,
            notes=budget.notes,
            categories=[
                self._read_category(category, category_usage.get(category.category_id, ZERO))
                for category in budget.categories
            ],
            alerts=alerts,
            created_at=budget.created_at,
            updated_at=budget.updated_at,
        )

    def _read_category(
        self,
        category: BudgetCategory,
        spent_amount: Decimal,
    ) -> BudgetCategoryRead:
        remaining = category.amount - spent_amount
        return BudgetCategoryRead(
            id=category.id,
            category_id=category.category_id,
            category=CategoryRead.model_validate(category.category) if category.category else None,
            amount=category.amount,
            spent_amount=spent_amount,
            remaining_amount=remaining,
            usage_percent=percent(spent_amount, category.amount),
        )

    def _read_alert(self, alert: BudgetAlert, usage_percent: Decimal) -> BudgetAlertRead:
        status_value = BudgetAlertStatus.OK
        triggered_at = alert.triggered_at
        if usage_percent >= alert.threshold_percent:
            status_value = (
                BudgetAlertStatus.EXCEEDED
                if alert.threshold_percent >= Decimal("100.00")
                else BudgetAlertStatus.WARNING
            )
            triggered_at = triggered_at or utc_now()
        return BudgetAlertRead(
            id=alert.id,
            threshold_percent=alert.threshold_percent,
            status=status_value,
            triggered_at=triggered_at,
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
            resource_type="budget",
            user_id=user_id,
            resource_id=resource_id,
        )


def split_totals(splits: list[TransactionSplit]) -> tuple[Decimal, Decimal]:
    spent = ZERO
    refunded = ZERO
    for split in splits:
        if split.split_type == WorkflowTransactionType.EXPENSE:
            spent += split.amount
        elif split.split_type == WorkflowTransactionType.REFUND:
            refunded += split.amount
    return spent, refunded


def category_totals(splits: list[TransactionSplit]) -> dict[uuid.UUID, Decimal]:
    totals: dict[uuid.UUID, Decimal] = {}
    for split in splits:
        if split.category_id is None:
            continue
        current = totals.get(split.category_id, ZERO)
        if split.split_type == WorkflowTransactionType.EXPENSE:
            current += split.amount
        elif split.split_type == WorkflowTransactionType.REFUND:
            current -= split.amount
        totals[split.category_id] = max(current, ZERO)
    return totals


def percent(value: Decimal, total: Decimal) -> Decimal:
    if total <= ZERO:
        return ZERO
    return (value / total * Decimal("100.00")).quantize(Decimal("0.01"))


def forecast_amount(value: Decimal, start_date: date, end_date: date, today: date) -> Decimal:
    elapsed = max((min(today, end_date) - start_date).days + 1, 1)
    total_days = max((end_date - start_date).days + 1, 1)
    return (value / Decimal(elapsed) * Decimal(total_days)).quantize(Decimal("0.01"))
