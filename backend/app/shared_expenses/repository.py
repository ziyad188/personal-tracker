import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.shared_expenses.models import (
    Reimbursement,
    SharedExpense,
    SharedExpenseParticipant,
)


class SharedExpenseRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_shared_expense(self, shared_expense: SharedExpense) -> SharedExpense:
        self.db.add(shared_expense)
        await self.db.flush()
        return shared_expense

    async def get_shared_expense(self, shared_expense_id: uuid.UUID) -> SharedExpense | None:
        result = await self.db.scalars(
            select(SharedExpense)
            .options(
                selectinload(SharedExpense.category),
                selectinload(SharedExpense.merchant),
                selectinload(SharedExpense.participants).selectinload(
                    SharedExpenseParticipant.contact
                ),
            )
            .where(SharedExpense.id == shared_expense_id)
        )
        return result.first()

    async def list_shared_expenses(self, *, user_id: uuid.UUID) -> list[SharedExpense]:
        result = await self.db.scalars(
            select(SharedExpense)
            .options(
                selectinload(SharedExpense.category),
                selectinload(SharedExpense.merchant),
                selectinload(SharedExpense.participants).selectinload(
                    SharedExpenseParticipant.contact
                ),
            )
            .where(SharedExpense.user_id == user_id)
            .order_by(SharedExpense.expense_date.desc(), SharedExpense.created_at.desc())
        )
        return list(result)

    async def get_participant(
        self,
        participant_id: uuid.UUID,
    ) -> SharedExpenseParticipant | None:
        result = await self.db.scalars(
            select(SharedExpenseParticipant)
            .options(
                selectinload(SharedExpenseParticipant.contact),
                selectinload(SharedExpenseParticipant.shared_expense),
            )
            .where(SharedExpenseParticipant.id == participant_id)
        )
        return result.first()

    async def create_reimbursement(self, reimbursement: Reimbursement) -> Reimbursement:
        self.db.add(reimbursement)
        await self.db.flush()
        return reimbursement

    async def list_reimbursements(self, shared_expense_id: uuid.UUID) -> list[Reimbursement]:
        result = await self.db.scalars(
            select(Reimbursement)
            .where(Reimbursement.shared_expense_id == shared_expense_id)
            .order_by(Reimbursement.paid_on.asc(), Reimbursement.created_at.asc())
        )
        return list(result)
