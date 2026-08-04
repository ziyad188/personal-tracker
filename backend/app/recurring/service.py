import calendar
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date, timedelta
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import Account, AccountStatus
from app.accounts.repository import AccountRepository
from app.accounts.schemas import AccountRead
from app.auth.models import AuditLog, User
from app.auth.repository import AuthRepository
from app.auth.security import utc_now
from app.recurring.models import (
    OccurrenceStatus,
    RecurrenceFrequency,
    RecurringOccurrence,
    RecurringStatus,
    RecurringTransaction,
    Subscription,
    SubscriptionStatus,
)
from app.recurring.repository import RecurringRepository
from app.recurring.schemas import (
    GeneratedOccurrenceRead,
    RecurringOccurrenceRead,
    RecurringTransactionCreate,
    RecurringTransactionRead,
    RecurringTransactionUpdate,
    SubscriptionCreate,
    SubscriptionRead,
    SubscriptionUpdate,
)
from app.transactions.models import CategoryType, Merchant, WorkflowTransactionType
from app.transactions.repository import TransactionWorkflowRepository
from app.transactions.schemas import (
    CategoryRead,
    ExpenseCreate,
    IncomeCreate,
    MerchantRead,
    MoneyTransactionRead,
    RefundCreate,
    TransferCreate,
)
from app.transactions.service import TransactionWorkflowService

ZERO = Decimal("0.00")


class RecurringService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = RecurringRepository(db)
        self.account_repository = AccountRepository(db)
        self.transaction_repository = TransactionWorkflowRepository(db)
        self.auth_repository = AuthRepository(db)

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        try:
            yield
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

    async def create_recurring_transaction(
        self,
        *,
        user: User,
        payload: RecurringTransactionCreate,
    ) -> RecurringTransactionRead:
        async with self.transaction():
            await self._validate_recurring_payload(user=user, payload=payload)
            recurring = RecurringTransaction(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                transaction_type=payload.transaction_type,
                mode=payload.mode,
                frequency=payload.frequency,
                interval_count=payload.interval_count,
                start_date=payload.start_date,
                end_date=payload.end_date,
                next_due_date=payload.start_date,
                source_account_id=payload.source_account_id,
                destination_account_id=payload.destination_account_id,
                category_id=payload.category_id,
                merchant_id=payload.merchant_id,
                amount=payload.amount,
                currency=payload.currency,
                description=payload.description.strip(),
                notes=payload.notes,
            )
            await self.repository.create_recurring_transaction(recurring)
            await self._audit(
                user_id=user.id,
                action="recurring_transactions.created",
                resource_id=recurring.id,
            )
            await self.db.flush()
            loaded = await self._get_recurring(user=user, recurring_id=recurring.id)
            return self._read_recurring(loaded)

    async def list_recurring_transactions(self, *, user: User) -> list[RecurringTransactionRead]:
        items = await self.repository.list_recurring_transactions(user_id=user.id)
        return [self._read_recurring(item) for item in items]

    async def get_recurring_transaction(
        self,
        *,
        user: User,
        recurring_id: uuid.UUID,
    ) -> RecurringTransactionRead:
        recurring = await self._get_recurring(user=user, recurring_id=recurring_id)
        return self._read_recurring(recurring)

    async def update_recurring_transaction(
        self,
        *,
        user: User,
        recurring_id: uuid.UUID,
        payload: RecurringTransactionUpdate,
    ) -> RecurringTransactionRead:
        async with self.transaction():
            recurring = await self._get_recurring(user=user, recurring_id=recurring_id)
            update_data = payload.model_dump(exclude_unset=True)
            for field in (
                "name",
                "mode",
                "frequency",
                "interval_count",
                "end_date",
                "amount",
                "description",
                "notes",
            ):
                if field in update_data:
                    value = update_data[field]
                    setattr(
                        recurring,
                        field,
                        value.strip() if field in ("name", "description") and value else value,
                    )
            if (
                recurring.end_date
                and recurring.next_due_date
                and recurring.next_due_date > recurring.end_date
            ):
                recurring.status = RecurringStatus.ENDED
                recurring.next_due_date = None
            recurring.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="recurring_transactions.updated",
                resource_id=recurring.id,
            )
            return self._read_recurring(recurring)

    async def pause_recurring_transaction(
        self,
        *,
        user: User,
        recurring_id: uuid.UUID,
    ) -> RecurringTransactionRead:
        async with self.transaction():
            recurring = await self._get_recurring(user=user, recurring_id=recurring_id)
            recurring.status = RecurringStatus.PAUSED
            recurring.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="recurring_transactions.paused",
                resource_id=recurring.id,
            )
            return self._read_recurring(recurring)

    async def resume_recurring_transaction(
        self,
        *,
        user: User,
        recurring_id: uuid.UUID,
    ) -> RecurringTransactionRead:
        async with self.transaction():
            recurring = await self._get_recurring(user=user, recurring_id=recurring_id)
            recurring.status = RecurringStatus.ACTIVE
            if recurring.next_due_date is None:
                recurring.next_due_date = next_occurrence_date(
                    recurring.start_date,
                    recurring.frequency,
                    recurring.interval_count,
                )
            recurring.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="recurring_transactions.resumed",
                resource_id=recurring.id,
            )
            return self._read_recurring(recurring)

    async def skip_next_occurrence(
        self,
        *,
        user: User,
        recurring_id: uuid.UUID,
    ) -> RecurringTransactionRead:
        async with self.transaction():
            recurring = await self._get_recurring(user=user, recurring_id=recurring_id)
            if recurring.status != RecurringStatus.ACTIVE or recurring.next_due_date is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Recurring transaction has no active next occurrence",
                )
            existing = await self.repository.get_occurrence(
                recurring_id=recurring.id,
                scheduled_date=recurring.next_due_date,
            )
            if existing is None:
                recurring.occurrences.append(
                    RecurringOccurrence(
                        user_id=user.id,
                        created_by=user.id,
                        updated_by=user.id,
                        scheduled_date=recurring.next_due_date,
                        status=OccurrenceStatus.SKIPPED,
                    )
                )
                await self.db.flush()
            recurring.next_due_date = next_valid_due_date(recurring, recurring.next_due_date)
            recurring.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="recurring_transactions.skipped",
                resource_id=recurring.id,
            )
            loaded = await self._get_recurring(user=user, recurring_id=recurring.id)
            return self._read_recurring(loaded)

    async def generate_due_occurrences(self, *, user: User) -> list[GeneratedOccurrenceRead]:
        generated: list[GeneratedOccurrenceRead] = []
        due_items = await self.repository.list_due_auto_create(
            user_id=user.id,
            due_on_or_before=utc_now().date(),
        )
        for recurring in due_items:
            if recurring.status != RecurringStatus.ACTIVE or recurring.next_due_date is None:
                continue
            occurrence_date = recurring.next_due_date
            existing = await self.repository.get_occurrence(
                recurring_id=recurring.id,
                scheduled_date=occurrence_date,
            )
            if existing is not None:
                continue
            money_transaction = await self._create_money_transaction(
                user=user,
                recurring=recurring,
                transaction_date=occurrence_date,
            )
            async with self.transaction():
                recurring = await self._get_recurring(user=user, recurring_id=recurring.id)
                occurrence = await self.repository.get_occurrence(
                    recurring_id=recurring.id,
                    scheduled_date=occurrence_date,
                )
                if occurrence is None:
                    occurrence = RecurringOccurrence(
                        user_id=user.id,
                        created_by=user.id,
                        updated_by=user.id,
                        recurring_transaction_id=recurring.id,
                        scheduled_date=occurrence_date,
                        status=OccurrenceStatus.CREATED,
                        transaction_id=money_transaction.transaction.id,
                    )
                    await self.repository.create_occurrence(occurrence)
                recurring.next_due_date = next_valid_due_date(recurring, occurrence_date)
                recurring.updated_by = user.id
                await self._audit(
                    user_id=user.id,
                    action="recurring_transactions.occurrence_created",
                    resource_id=recurring.id,
                )
                generated.append(
                    GeneratedOccurrenceRead(
                        occurrence=RecurringOccurrenceRead.model_validate(occurrence),
                        transaction=money_transaction,
                    )
                )
        return generated

    async def create_subscription(
        self,
        *,
        user: User,
        payload: SubscriptionCreate,
    ) -> SubscriptionRead:
        async with self.transaction():
            account = await self._get_account(user=user, account_id=payload.account_id)
            self._validate_currency(account, payload.currency)
            if payload.category_id:
                await self._get_category(user=user, category_id=payload.category_id)
            subscription = Subscription(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                account_id=account.id,
                category_id=payload.category_id,
                amount=payload.amount,
                currency=payload.currency,
                frequency=payload.frequency,
                started_on=payload.started_on,
                next_due_date=payload.next_due_date,
                notes=payload.notes,
            )
            await self.repository.create_subscription(subscription)
            await self._audit(
                user_id=user.id,
                action="subscriptions.created",
                resource_id=subscription.id,
            )
            loaded = await self._get_subscription(user=user, subscription_id=subscription.id)
            return self._read_subscription(loaded)

    async def list_subscriptions(self, *, user: User) -> list[SubscriptionRead]:
        subscriptions = await self.repository.list_subscriptions(user_id=user.id)
        return [self._read_subscription(item) for item in subscriptions]

    async def get_subscription(self, *, user: User, subscription_id: uuid.UUID) -> SubscriptionRead:
        subscription = await self._get_subscription(user=user, subscription_id=subscription_id)
        return self._read_subscription(subscription)

    async def update_subscription(
        self,
        *,
        user: User,
        subscription_id: uuid.UUID,
        payload: SubscriptionUpdate,
    ) -> SubscriptionRead:
        async with self.transaction():
            subscription = await self._get_subscription(user=user, subscription_id=subscription_id)
            update_data = payload.model_dump(exclude_unset=True)
            for field in ("name", "amount", "frequency", "next_due_date", "status", "notes"):
                if field in update_data:
                    value = update_data[field]
                    setattr(
                        subscription,
                        field,
                        value.strip() if field == "name" and value else value,
                    )
            subscription.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="subscriptions.updated",
                resource_id=subscription.id,
            )
            return self._read_subscription(subscription)

    async def cancel_subscription(
        self,
        *,
        user: User,
        subscription_id: uuid.UUID,
    ) -> SubscriptionRead:
        async with self.transaction():
            subscription = await self._get_subscription(user=user, subscription_id=subscription_id)
            subscription.status = SubscriptionStatus.CANCELLED
            subscription.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="subscriptions.cancelled",
                resource_id=subscription.id,
            )
            return self._read_subscription(subscription)

    async def _create_money_transaction(
        self,
        *,
        user: User,
        recurring: RecurringTransaction,
        transaction_date: date,
    ) -> MoneyTransactionRead:
        workflow = TransactionWorkflowService(self.db)
        if recurring.transaction_type == WorkflowTransactionType.INCOME:
            if recurring.destination_account_id is None:
                raise HTTPException(status_code=500, detail="Recurring income account missing")
            return await workflow.create_income(
                user=user,
                payload=IncomeCreate(
                    account_id=recurring.destination_account_id,
                    amount=recurring.amount,
                    currency=recurring.currency,
                    transaction_date=transaction_date,
                    description=recurring.description,
                    category_id=recurring.category_id,
                    merchant_id=recurring.merchant_id,
                    notes=recurring.notes,
                    tags=["recurring"],
                ),
            )
        if recurring.transaction_type == WorkflowTransactionType.EXPENSE:
            if recurring.source_account_id is None or recurring.category_id is None:
                raise HTTPException(status_code=500, detail="Recurring expense account missing")
            return await workflow.create_expense(
                user=user,
                payload=ExpenseCreate(
                    account_id=recurring.source_account_id,
                    amount=recurring.amount,
                    currency=recurring.currency,
                    transaction_date=transaction_date,
                    description=recurring.description,
                    category_id=recurring.category_id,
                    merchant_id=recurring.merchant_id,
                    notes=recurring.notes,
                    tags=["recurring"],
                ),
            )
        if recurring.transaction_type == WorkflowTransactionType.REFUND:
            if recurring.source_account_id is None:
                raise HTTPException(status_code=500, detail="Recurring refund account missing")
            return await workflow.create_refund(
                user=user,
                payload=RefundCreate(
                    account_id=recurring.source_account_id,
                    amount=recurring.amount,
                    currency=recurring.currency,
                    transaction_date=transaction_date,
                    description=recurring.description,
                    category_id=recurring.category_id,
                    merchant_id=recurring.merchant_id,
                    notes=recurring.notes,
                    tags=["recurring"],
                ),
            )
        if recurring.source_account_id is None or recurring.destination_account_id is None:
            raise HTTPException(status_code=500, detail="Recurring transfer accounts missing")
        return await workflow.create_transfer(
            user=user,
            payload=TransferCreate(
                source_account_id=recurring.source_account_id,
                destination_account_id=recurring.destination_account_id,
                amount=recurring.amount,
                currency=recurring.currency,
                transaction_date=transaction_date,
                description=recurring.description,
                notes=recurring.notes,
                tags=["recurring"],
            ),
        )

    async def _validate_recurring_payload(
        self,
        *,
        user: User,
        payload: RecurringTransactionCreate,
    ) -> None:
        for account_id in (payload.source_account_id, payload.destination_account_id):
            if account_id:
                account = await self._get_account(user=user, account_id=account_id)
                self._validate_currency(account, payload.currency)
        if payload.category_id:
            await self._get_category(user=user, category_id=payload.category_id)
        if payload.merchant_id:
            await self._get_merchant(user=user, merchant_id=payload.merchant_id)

    async def _get_recurring(
        self,
        *,
        user: User,
        recurring_id: uuid.UUID,
    ) -> RecurringTransaction:
        recurring = await self.repository.get_recurring_transaction(recurring_id)
        if not recurring or recurring.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Recurring transaction not found",
            )
        return recurring

    async def _get_subscription(self, *, user: User, subscription_id: uuid.UUID) -> Subscription:
        subscription = await self.repository.get_subscription(subscription_id)
        if not subscription or subscription.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Subscription not found",
            )
        return subscription

    async def _get_account(self, *, user: User, account_id: uuid.UUID) -> Account:
        account = await self.account_repository.get_account(account_id)
        if not account or account.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Account not found")
        if account.status == AccountStatus.ARCHIVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Account is archived",
            )
        return account

    async def _get_category(self, *, user: User, category_id: uuid.UUID) -> None:
        category = await self.transaction_repository.get_category(category_id)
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

    async def _get_merchant(self, *, user: User, merchant_id: uuid.UUID) -> Merchant:
        merchant = await self.transaction_repository.get_merchant(merchant_id)
        if not merchant or merchant.user_id != user.id or not merchant.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Merchant not found",
            )
        return merchant

    def _read_recurring(self, recurring: RecurringTransaction) -> RecurringTransactionRead:
        return RecurringTransactionRead(
            id=recurring.id,
            name=recurring.name,
            transaction_type=recurring.transaction_type,
            mode=recurring.mode,
            status=recurring.status,
            frequency=recurring.frequency,
            interval_count=recurring.interval_count,
            start_date=recurring.start_date,
            end_date=recurring.end_date,
            next_due_date=recurring.next_due_date,
            source_account_id=recurring.source_account_id,
            source_account=AccountRead.model_validate(recurring.source_account)
            if recurring.source_account
            else None,
            destination_account_id=recurring.destination_account_id,
            destination_account=AccountRead.model_validate(recurring.destination_account)
            if recurring.destination_account
            else None,
            category_id=recurring.category_id,
            category=CategoryRead.model_validate(recurring.category)
            if recurring.category
            else None,
            merchant_id=recurring.merchant_id,
            merchant=MerchantRead.model_validate(recurring.merchant)
            if recurring.merchant
            else None,
            amount=recurring.amount,
            currency=recurring.currency,
            description=recurring.description,
            notes=recurring.notes,
            is_missed=is_missed(recurring),
            occurrences=[
                RecurringOccurrenceRead.model_validate(occurrence)
                for occurrence in sorted(
                    recurring.occurrences,
                    key=lambda item: item.scheduled_date,
                )
            ],
            created_at=recurring.created_at,
            updated_at=recurring.updated_at,
        )

    def _read_subscription(self, subscription: Subscription) -> SubscriptionRead:
        return SubscriptionRead(
            id=subscription.id,
            name=subscription.name,
            account_id=subscription.account_id,
            account=AccountRead.model_validate(subscription.account)
            if subscription.account
            else None,
            category_id=subscription.category_id,
            category=CategoryRead.model_validate(subscription.category)
            if subscription.category
            else None,
            recurring_transaction_id=subscription.recurring_transaction_id,
            amount=subscription.amount,
            currency=subscription.currency,
            frequency=subscription.frequency,
            annual_cost=annual_cost(subscription.amount, subscription.frequency),
            started_on=subscription.started_on,
            next_due_date=subscription.next_due_date,
            status=subscription.status,
            notes=subscription.notes,
            created_at=subscription.created_at,
            updated_at=subscription.updated_at,
        )

    def _validate_currency(self, account: Account, currency: str) -> None:
        if account.currency != currency:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Currency does not match account currency",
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
            resource_type="recurring",
            user_id=user_id,
            resource_id=resource_id,
        )


def next_valid_due_date(recurring: RecurringTransaction, current_due_date: date) -> date | None:
    next_due = next_occurrence_date(
        current_due_date,
        recurring.frequency,
        recurring.interval_count,
    )
    if recurring.end_date and next_due > recurring.end_date:
        recurring.status = RecurringStatus.ENDED
        return None
    return next_due


def next_occurrence_date(
    current: date,
    frequency: RecurrenceFrequency,
    interval_count: int,
) -> date:
    if frequency == RecurrenceFrequency.DAILY:
        return current + timedelta(days=interval_count)
    if frequency == RecurrenceFrequency.WEEKLY:
        return current + timedelta(weeks=interval_count)
    if frequency == RecurrenceFrequency.YEARLY:
        return add_months(current, interval_count * 12)
    return add_months(current, interval_count)


def add_months(value: date, months: int) -> date:
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def is_missed(recurring: RecurringTransaction) -> bool:
    return (
        recurring.status == RecurringStatus.ACTIVE
        and recurring.next_due_date is not None
        and recurring.next_due_date < utc_now().date()
    )


def annual_cost(amount: Decimal, frequency: RecurrenceFrequency) -> Decimal:
    multiplier = {
        RecurrenceFrequency.DAILY: Decimal("365"),
        RecurrenceFrequency.WEEKLY: Decimal("52"),
        RecurrenceFrequency.MONTHLY: Decimal("12"),
        RecurrenceFrequency.YEARLY: Decimal("1"),
    }[frequency]
    return (amount * multiplier).quantize(Decimal("0.01"))
