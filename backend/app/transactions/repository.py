import uuid

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.accounts.models import Account
from app.ledger.models import Transaction, TransactionEntry
from app.transactions.models import (
    Category,
    CategoryType,
    Merchant,
    Tag,
    TransactionSplit,
    TransactionTag,
    WorkflowTransactionType,
)

SYSTEM_ACCOUNT_PREFIX = "__system__:"


class TransactionWorkflowRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_category(self, category_id: uuid.UUID) -> Category | None:
        return await self.db.get(Category, category_id)

    async def list_categories(
        self,
        *,
        user_id: uuid.UUID,
        include_inactive: bool = False,
        category_type: CategoryType | None = None,
    ) -> list[Category]:
        query = select(Category).where(Category.user_id == user_id).order_by(Category.name.asc())
        if not include_inactive:
            query = query.where(Category.is_active.is_(True))
        if category_type:
            query = query.where(Category.category_type == category_type)
        result = await self.db.scalars(query)
        return list(result)

    async def create_category(self, category: Category) -> Category:
        self.db.add(category)
        await self.db.flush()
        return category

    async def get_merchant(self, merchant_id: uuid.UUID) -> Merchant | None:
        return await self.db.get(Merchant, merchant_id)

    async def list_merchants(
        self, *, user_id: uuid.UUID, include_inactive: bool = False
    ) -> list[Merchant]:
        query = select(Merchant).where(Merchant.user_id == user_id).order_by(Merchant.name.asc())
        if not include_inactive:
            query = query.where(Merchant.is_active.is_(True))
        result = await self.db.scalars(query)
        return list(result)

    async def create_merchant(self, merchant: Merchant) -> Merchant:
        self.db.add(merchant)
        await self.db.flush()
        return merchant

    async def get_system_account(
        self,
        *,
        user_id: uuid.UUID,
        name: str,
        currency: str,
    ) -> Account | None:
        result = await self.db.scalars(
            select(Account).where(
                Account.user_id == user_id,
                Account.name == f"{SYSTEM_ACCOUNT_PREFIX}{name}:{currency}",
            )
        )
        return result.first()

    async def get_or_create_tag(self, *, user_id: uuid.UUID, name: str) -> Tag:
        result = await self.db.scalars(select(Tag).where(Tag.user_id == user_id, Tag.name == name))
        tag = result.first()
        if tag:
            return tag
        tag = Tag(user_id=user_id, created_by=user_id, updated_by=user_id, name=name)
        self.db.add(tag)
        await self.db.flush()
        return tag

    async def add_split(self, split: TransactionSplit) -> TransactionSplit:
        self.db.add(split)
        await self.db.flush()
        return split

    async def add_transaction_tag(
        self,
        *,
        user_id: uuid.UUID,
        transaction_id: uuid.UUID,
        tag_id: uuid.UUID,
    ) -> TransactionTag:
        transaction_tag = TransactionTag(
            user_id=user_id,
            created_by=user_id,
            updated_by=user_id,
            transaction_id=transaction_id,
            tag_id=tag_id,
        )
        self.db.add(transaction_tag)
        await self.db.flush()
        return transaction_tag

    async def list_splits(self, transaction_id: uuid.UUID) -> list[TransactionSplit]:
        result = await self.db.scalars(
            select(TransactionSplit)
            .options(
                selectinload(TransactionSplit.category),
                selectinload(TransactionSplit.merchant),
            )
            .where(TransactionSplit.transaction_id == transaction_id)
            .order_by(TransactionSplit.created_at.asc())
        )
        return list(result)

    async def list_tag_names(self, transaction_id: uuid.UUID) -> list[str]:
        result = await self.db.scalars(
            select(Tag.name)
            .join(TransactionTag, TransactionTag.tag_id == Tag.id)
            .where(TransactionTag.transaction_id == transaction_id)
            .order_by(Tag.name.asc())
        )
        return list(result)

    async def list_transactions(
        self,
        *,
        user_id: uuid.UUID,
        transaction_type: WorkflowTransactionType | None = None,
        category_id: uuid.UUID | None = None,
        search: str | None = None,
    ) -> list[Transaction]:
        query = (
            select(Transaction)
            .options(
                selectinload(Transaction.entries)
                .selectinload(TransactionEntry.account)
                .selectinload(Account.institution),
            )
            .where(Transaction.user_id == user_id)
            .order_by(Transaction.transaction_date.desc(), Transaction.created_at.desc())
            .limit(100)
        )
        if transaction_type or category_id:
            query = query.join(TransactionSplit, TransactionSplit.transaction_id == Transaction.id)
        if transaction_type:
            query = query.where(TransactionSplit.split_type == transaction_type)
        if category_id:
            query = query.where(TransactionSplit.category_id == category_id)
        if search:
            pattern = f"%{search}%"
            query = query.where(
                or_(Transaction.description.ilike(pattern), Transaction.notes.ilike(pattern))
            )
        result = await self.db.scalars(query)
        return list(result.unique())
