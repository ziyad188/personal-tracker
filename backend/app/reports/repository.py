import uuid
from dataclasses import dataclass
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.accounts.models import Account
from app.ledger.models import Transaction, TransactionEntry, TransactionStatus
from app.people.models import PeopleLedgerStatus, Receivable
from app.transactions.models import TransactionSplit


@dataclass(frozen=True)
class ReportSplit:
    split: TransactionSplit
    transaction_id: uuid.UUID
    transaction_date: date


class ReportRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def posted_splits(
        self,
        *,
        user_id: uuid.UUID,
        start_date: date,
        end_date: date,
        category_id: uuid.UUID | None = None,
    ) -> list[ReportSplit]:
        query = (
            select(TransactionSplit, Transaction.id, Transaction.transaction_date)
            .join(Transaction, Transaction.id == TransactionSplit.transaction_id)
            .options(
                selectinload(TransactionSplit.category),
                selectinload(TransactionSplit.merchant),
            )
            .where(
                TransactionSplit.user_id == user_id,
                Transaction.status == TransactionStatus.POSTED,
                Transaction.transaction_date >= start_date,
                Transaction.transaction_date <= end_date,
            )
        )
        if category_id is not None:
            query = query.where(TransactionSplit.category_id == category_id)
        result = await self.db.execute(query)
        return [
            ReportSplit(split=split, transaction_id=transaction_id, transaction_date=txn_date)
            for split, transaction_id, txn_date in result.all()
        ]

    async def entries_for_transactions(
        self,
        *,
        transaction_ids: set[uuid.UUID],
    ) -> dict[uuid.UUID, list[TransactionEntry]]:
        if not transaction_ids:
            return {}
        result = await self.db.scalars(
            select(TransactionEntry)
            .options(selectinload(TransactionEntry.account).selectinload(Account.institution))
            .where(TransactionEntry.transaction_id.in_(transaction_ids))
            .order_by(TransactionEntry.line_number.asc())
        )
        grouped: dict[uuid.UUID, list[TransactionEntry]] = {}
        for entry in result:
            grouped.setdefault(entry.transaction_id, []).append(entry)
        return grouped

    async def posted_entries_before(
        self,
        *,
        user_id: uuid.UUID,
        before_date: date,
    ) -> list[TransactionEntry]:
        result = await self.db.scalars(
            select(TransactionEntry)
            .join(Transaction, Transaction.id == TransactionEntry.transaction_id)
            .options(selectinload(TransactionEntry.account).selectinload(Account.institution))
            .where(
                TransactionEntry.user_id == user_id,
                Transaction.status == TransactionStatus.POSTED,
                Transaction.transaction_date < before_date,
            )
        )
        return list(result)

    async def posted_entries_until(
        self,
        *,
        user_id: uuid.UUID,
        end_date: date,
    ) -> list[TransactionEntry]:
        result = await self.db.scalars(
            select(TransactionEntry)
            .join(Transaction, Transaction.id == TransactionEntry.transaction_id)
            .options(selectinload(TransactionEntry.account).selectinload(Account.institution))
            .where(
                TransactionEntry.user_id == user_id,
                Transaction.status == TransactionStatus.POSTED,
                Transaction.transaction_date <= end_date,
            )
        )
        return list(result)

    async def receivables(self, *, user_id: uuid.UUID) -> list[Receivable]:
        result = await self.db.scalars(
            select(Receivable).where(
                Receivable.user_id == user_id,
                Receivable.status.in_([PeopleLedgerStatus.OPEN, PeopleLedgerStatus.PARTIAL]),
            )
        )
        return list(result)
