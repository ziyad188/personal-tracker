import uuid
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.accounts.models import Account
from app.credit_cards.models import (
    CreditCard,
    CreditCardPayment,
    CreditCardStatement,
    CreditCardStatementTransaction,
    CreditCardStatus,
)
from app.ledger.models import Transaction, TransactionEntry


class CreditCardRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_card(self, card: CreditCard) -> CreditCard:
        self.db.add(card)
        await self.db.flush()
        await self.db.refresh(card, attribute_names=["account", "default_payment_account"])
        return card

    async def get_card(self, card_id: uuid.UUID) -> CreditCard | None:
        result = await self.db.scalars(
            select(CreditCard)
            .options(
                selectinload(CreditCard.account),
                selectinload(CreditCard.default_payment_account),
            )
            .where(CreditCard.id == card_id)
        )
        return result.first()

    async def list_cards(
        self, *, user_id: uuid.UUID, include_inactive: bool = False
    ) -> list[CreditCard]:
        query = (
            select(CreditCard)
            .options(
                selectinload(CreditCard.account),
                selectinload(CreditCard.default_payment_account),
            )
            .where(CreditCard.user_id == user_id)
            .order_by(CreditCard.name.asc())
        )
        if not include_inactive:
            query = query.where(CreditCard.status == CreditCardStatus.ACTIVE)
        result = await self.db.scalars(query)
        return list(result)

    async def create_payment(self, payment: CreditCardPayment) -> CreditCardPayment:
        self.db.add(payment)
        await self.db.flush()
        return payment

    async def create_statement(self, statement: CreditCardStatement) -> CreditCardStatement:
        self.db.add(statement)
        await self.db.flush()
        return statement

    async def get_statement(self, statement_id: uuid.UUID) -> CreditCardStatement | None:
        result = await self.db.scalars(
            select(CreditCardStatement)
            .options(selectinload(CreditCardStatement.credit_card).selectinload(CreditCard.account))
            .where(CreditCardStatement.id == statement_id)
        )
        return result.first()

    async def list_statements(
        self, *, user_id: uuid.UUID, card_id: uuid.UUID
    ) -> list[CreditCardStatement]:
        result = await self.db.scalars(
            select(CreditCardStatement)
            .where(
                CreditCardStatement.user_id == user_id,
                CreditCardStatement.credit_card_id == card_id,
            )
            .order_by(CreditCardStatement.statement_end_date.desc())
        )
        return list(result)

    async def clear_statement_transactions(self, statement_id: uuid.UUID) -> None:
        existing = await self.db.scalars(
            select(CreditCardStatementTransaction).where(
                CreditCardStatementTransaction.statement_id == statement_id
            )
        )
        for item in existing:
            await self.db.delete(item)
        await self.db.flush()

    async def add_statement_transaction(
        self, item: CreditCardStatementTransaction
    ) -> CreditCardStatementTransaction:
        self.db.add(item)
        await self.db.flush()
        return item

    async def list_statement_transactions(
        self, statement_id: uuid.UUID
    ) -> list[CreditCardStatementTransaction]:
        result = await self.db.scalars(
            select(CreditCardStatementTransaction)
            .options(selectinload(CreditCardStatementTransaction.transaction))
            .where(CreditCardStatementTransaction.statement_id == statement_id)
            .order_by(CreditCardStatementTransaction.created_at.asc())
        )
        return list(result)

    async def list_card_transactions(
        self,
        *,
        user_id: uuid.UUID,
        account_id: uuid.UUID,
    ) -> list[Transaction]:
        result = await self.db.scalars(
            select(Transaction)
            .join(TransactionEntry, TransactionEntry.transaction_id == Transaction.id)
            .options(
                selectinload(Transaction.entries)
                .selectinload(TransactionEntry.account)
                .selectinload(Account.institution),
            )
            .where(
                Transaction.user_id == user_id,
                TransactionEntry.account_id == account_id,
            )
            .order_by(Transaction.transaction_date.desc(), Transaction.created_at.desc())
            .limit(100)
        )
        return list(result.unique())

    async def list_card_transactions_for_cycle(
        self,
        *,
        user_id: uuid.UUID,
        account_id: uuid.UUID,
        start_date: date,
        end_date: date,
    ) -> list[Transaction]:
        result = await self.db.scalars(
            select(Transaction)
            .join(TransactionEntry, TransactionEntry.transaction_id == Transaction.id)
            .options(
                selectinload(Transaction.entries)
                .selectinload(TransactionEntry.account)
                .selectinload(Account.institution),
            )
            .where(
                Transaction.user_id == user_id,
                TransactionEntry.account_id == account_id,
                Transaction.transaction_date >= start_date,
                Transaction.transaction_date <= end_date,
            )
            .order_by(Transaction.transaction_date.asc(), Transaction.created_at.asc())
        )
        return list(result.unique())
