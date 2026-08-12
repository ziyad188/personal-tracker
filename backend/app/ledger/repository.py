import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.accounts.models import Account
from app.ledger.models import (
    Transaction,
    TransactionEntry,
    TransactionLink,
    TransactionLinkType,
    TransactionStatus,
)


class LedgerRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_account(self, account_id: uuid.UUID) -> Account | None:
        return await self.db.get(Account, account_id)

    async def get_transaction(self, transaction_id: uuid.UUID) -> Transaction | None:
        result = await self.db.scalars(
            select(Transaction)
            .options(
                selectinload(Transaction.entries)
                .selectinload(TransactionEntry.account)
                .selectinload(Account.institution),
            )
            .where(Transaction.id == transaction_id)
        )
        return result.first()

    async def create_transaction(self, transaction: Transaction) -> Transaction:
        self.db.add(transaction)
        await self.db.flush()
        return transaction

    async def list_transactions(
        self,
        *,
        user_id: uuid.UUID,
        account_id: uuid.UUID | None = None,
        status: TransactionStatus | None = None,
        limit: int = 50,
    ) -> list[Transaction]:
        statement = (
            select(Transaction)
            .options(
                selectinload(Transaction.entries)
                .selectinload(TransactionEntry.account)
                .selectinload(Account.institution),
            )
            .where(Transaction.user_id == user_id)
            .order_by(Transaction.transaction_date.desc(), Transaction.created_at.desc())
            .limit(limit)
        )
        if status is not None:
            statement = statement.where(Transaction.status == status)
        if account_id is not None:
            statement = statement.join(TransactionEntry).where(
                TransactionEntry.account_id == account_id
            )

        result = await self.db.scalars(statement)
        return list(result.unique())

    async def create_link(
        self,
        *,
        user_id: uuid.UUID,
        source_transaction_id: uuid.UUID,
        target_transaction_id: uuid.UUID,
        link_type: TransactionLinkType,
    ) -> TransactionLink:
        link = TransactionLink(
            user_id=user_id,
            created_by=user_id,
            updated_by=user_id,
            source_transaction_id=source_transaction_id,
            target_transaction_id=target_transaction_id,
            link_type=link_type,
        )
        self.db.add(link)
        await self.db.flush()
        return link

    async def list_posted_entries_for_account(
        self,
        *,
        user_id: uuid.UUID,
        account_id: uuid.UUID,
    ) -> list[TransactionEntry]:
        result = await self.db.scalars(
            select(TransactionEntry)
            .join(Transaction, Transaction.id == TransactionEntry.transaction_id)
            .options(
                selectinload(TransactionEntry.account).selectinload(Account.institution)
            )
            .where(
                TransactionEntry.user_id == user_id,
                TransactionEntry.account_id == account_id,
                Transaction.status.in_((TransactionStatus.POSTED, TransactionStatus.REVERSED)),
            )
            .order_by(Transaction.transaction_date.asc(), TransactionEntry.created_at.asc())
        )
        return list(result)
