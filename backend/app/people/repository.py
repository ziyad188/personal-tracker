import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.people.models import (
    Borrowing,
    BorrowingRepayment,
    Contact,
    ContactStatus,
    Receivable,
    ReceivableRepayment,
)


class PeopleRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_contact(self, contact: Contact) -> Contact:
        self.db.add(contact)
        await self.db.flush()
        return contact

    async def get_contact(self, contact_id: uuid.UUID) -> Contact | None:
        return await self.db.get(Contact, contact_id)

    async def list_contacts(
        self, *, user_id: uuid.UUID, include_inactive: bool = False
    ) -> list[Contact]:
        query = (
            select(Contact)
            .where(Contact.user_id == user_id)
            .order_by(Contact.status.asc(), Contact.name.asc())
        )
        if not include_inactive:
            query = query.where(Contact.status == ContactStatus.ACTIVE)
        result = await self.db.scalars(query)
        return list(result)

    async def create_receivable(self, receivable: Receivable) -> Receivable:
        self.db.add(receivable)
        await self.db.flush()
        await self.db.refresh(receivable, attribute_names=["contact"])
        return receivable

    async def get_receivable(self, receivable_id: uuid.UUID) -> Receivable | None:
        result = await self.db.scalars(
            select(Receivable)
            .options(selectinload(Receivable.contact), selectinload(Receivable.account))
            .where(Receivable.id == receivable_id)
        )
        return result.first()

    async def list_receivables(self, *, user_id: uuid.UUID) -> list[Receivable]:
        result = await self.db.scalars(
            select(Receivable)
            .options(selectinload(Receivable.contact), selectinload(Receivable.account))
            .where(Receivable.user_id == user_id)
            .order_by(Receivable.due_date.asc(), Receivable.created_at.desc())
        )
        return list(result)

    async def list_contact_receivables(
        self, *, user_id: uuid.UUID, contact_id: uuid.UUID
    ) -> list[Receivable]:
        result = await self.db.scalars(
            select(Receivable)
            .options(selectinload(Receivable.contact), selectinload(Receivable.account))
            .where(Receivable.user_id == user_id, Receivable.contact_id == contact_id)
            .order_by(Receivable.created_at.desc())
        )
        return list(result)

    async def create_receivable_repayment(
        self, repayment: ReceivableRepayment
    ) -> ReceivableRepayment:
        self.db.add(repayment)
        await self.db.flush()
        return repayment

    async def list_receivable_repayments(
        self, receivable_id: uuid.UUID
    ) -> list[ReceivableRepayment]:
        result = await self.db.scalars(
            select(ReceivableRepayment)
            .where(ReceivableRepayment.receivable_id == receivable_id)
            .order_by(ReceivableRepayment.paid_on.asc(), ReceivableRepayment.created_at.asc())
        )
        return list(result)

    async def create_borrowing(self, borrowing: Borrowing) -> Borrowing:
        self.db.add(borrowing)
        await self.db.flush()
        await self.db.refresh(borrowing, attribute_names=["contact"])
        return borrowing

    async def get_borrowing(self, borrowing_id: uuid.UUID) -> Borrowing | None:
        result = await self.db.scalars(
            select(Borrowing)
            .options(selectinload(Borrowing.contact), selectinload(Borrowing.account))
            .where(Borrowing.id == borrowing_id)
        )
        return result.first()

    async def list_borrowings(self, *, user_id: uuid.UUID) -> list[Borrowing]:
        result = await self.db.scalars(
            select(Borrowing)
            .options(selectinload(Borrowing.contact), selectinload(Borrowing.account))
            .where(Borrowing.user_id == user_id)
            .order_by(Borrowing.due_date.asc(), Borrowing.created_at.desc())
        )
        return list(result)

    async def list_contact_borrowings(
        self, *, user_id: uuid.UUID, contact_id: uuid.UUID
    ) -> list[Borrowing]:
        result = await self.db.scalars(
            select(Borrowing)
            .options(selectinload(Borrowing.contact), selectinload(Borrowing.account))
            .where(Borrowing.user_id == user_id, Borrowing.contact_id == contact_id)
            .order_by(Borrowing.created_at.desc())
        )
        return list(result)

    async def create_borrowing_repayment(self, repayment: BorrowingRepayment) -> BorrowingRepayment:
        self.db.add(repayment)
        await self.db.flush()
        return repayment

    async def list_borrowing_repayments(self, borrowing_id: uuid.UUID) -> list[BorrowingRepayment]:
        result = await self.db.scalars(
            select(BorrowingRepayment)
            .where(BorrowingRepayment.borrowing_id == borrowing_id)
            .order_by(BorrowingRepayment.paid_on.asc(), BorrowingRepayment.created_at.asc())
        )
        return list(result)
