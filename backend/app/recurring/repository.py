import uuid
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.recurring.models import (
    RecurringMode,
    RecurringOccurrence,
    RecurringStatus,
    RecurringTransaction,
    Subscription,
)


class RecurringRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_recurring_transaction(
        self,
        recurring: RecurringTransaction,
    ) -> RecurringTransaction:
        self.db.add(recurring)
        await self.db.flush()
        return recurring

    async def get_recurring_transaction(
        self,
        recurring_id: uuid.UUID,
    ) -> RecurringTransaction | None:
        result = await self.db.scalars(
            select(RecurringTransaction)
            .options(
                selectinload(RecurringTransaction.source_account),
                selectinload(RecurringTransaction.destination_account),
                selectinload(RecurringTransaction.category),
                selectinload(RecurringTransaction.merchant),
                selectinload(RecurringTransaction.occurrences),
            )
            .where(RecurringTransaction.id == recurring_id)
        )
        return result.first()

    async def list_recurring_transactions(
        self,
        *,
        user_id: uuid.UUID,
    ) -> list[RecurringTransaction]:
        result = await self.db.scalars(
            select(RecurringTransaction)
            .options(
                selectinload(RecurringTransaction.source_account),
                selectinload(RecurringTransaction.destination_account),
                selectinload(RecurringTransaction.category),
                selectinload(RecurringTransaction.merchant),
                selectinload(RecurringTransaction.occurrences),
            )
            .where(RecurringTransaction.user_id == user_id)
            .order_by(RecurringTransaction.status.asc(), RecurringTransaction.next_due_date.asc())
        )
        return list(result)

    async def list_due_auto_create(
        self,
        *,
        user_id: uuid.UUID,
        due_on_or_before: date,
    ) -> list[RecurringTransaction]:
        result = await self.db.scalars(
            select(RecurringTransaction)
            .options(
                selectinload(RecurringTransaction.source_account),
                selectinload(RecurringTransaction.destination_account),
                selectinload(RecurringTransaction.category),
                selectinload(RecurringTransaction.merchant),
                selectinload(RecurringTransaction.occurrences),
            )
            .where(
                RecurringTransaction.user_id == user_id,
                RecurringTransaction.status == RecurringStatus.ACTIVE,
                RecurringTransaction.mode == RecurringMode.AUTO_CREATE,
                RecurringTransaction.next_due_date <= due_on_or_before,
            )
            .order_by(RecurringTransaction.next_due_date.asc())
        )
        return list(result)

    async def get_occurrence(
        self,
        *,
        recurring_id: uuid.UUID,
        scheduled_date: date,
    ) -> RecurringOccurrence | None:
        result = await self.db.scalars(
            select(RecurringOccurrence).where(
                RecurringOccurrence.recurring_transaction_id == recurring_id,
                RecurringOccurrence.scheduled_date == scheduled_date,
            )
        )
        return result.first()

    async def create_occurrence(self, occurrence: RecurringOccurrence) -> RecurringOccurrence:
        self.db.add(occurrence)
        await self.db.flush()
        return occurrence

    async def create_subscription(self, subscription: Subscription) -> Subscription:
        self.db.add(subscription)
        await self.db.flush()
        return subscription

    async def get_subscription(self, subscription_id: uuid.UUID) -> Subscription | None:
        result = await self.db.scalars(
            select(Subscription)
            .options(
                selectinload(Subscription.account),
                selectinload(Subscription.category),
                selectinload(Subscription.recurring_transaction),
            )
            .where(Subscription.id == subscription_id)
        )
        return result.first()

    async def list_subscriptions(self, *, user_id: uuid.UUID) -> list[Subscription]:
        result = await self.db.scalars(
            select(Subscription)
            .options(
                selectinload(Subscription.account),
                selectinload(Subscription.category),
                selectinload(Subscription.recurring_transaction),
            )
            .where(Subscription.user_id == user_id)
            .order_by(Subscription.status.asc(), Subscription.next_due_date.asc())
        )
        return list(result)
