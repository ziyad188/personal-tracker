import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import Account, AccountStatus, AccountType
from app.accounts.repository import AccountRepository
from app.auth.models import AuditLog, User
from app.auth.repository import AuthRepository
from app.auth.security import utc_now
from app.credit_cards.models import (
    CreditCard,
    CreditCardPayment,
    CreditCardStatement,
    CreditCardStatementTransaction,
    StatementPaymentStatus,
    StatementStatus,
)
from app.credit_cards.repository import CreditCardRepository
from app.credit_cards.schemas import (
    CreditCardCreate,
    CreditCardPaymentCreate,
    CreditCardPurchaseCreate,
    CreditCardRead,
    CreditCardRefundCreate,
    CreditCardStatementCreate,
    CreditCardStatementDetail,
    CreditCardStatementPaymentCreate,
    CreditCardStatementRead,
    CreditCardStatementTransactionRead,
    CreditCardSummary,
    CreditCardTransactionList,
    CreditCardUpdate,
)
from app.ledger.models import EntrySide, Transaction
from app.transactions.schemas import (
    ExpenseCreate,
    MoneyTransactionRead,
    RefundCreate,
    TransferCreate,
)
from app.transactions.service import TransactionWorkflowService

ZERO = Decimal("0.00")


class CreditCardService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = CreditCardRepository(db)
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

    async def create_card(self, *, user: User, payload: CreditCardCreate) -> CreditCard:
        async with self.transaction():
            default_payment_account = None
            if payload.default_payment_account_id:
                default_payment_account = await self._get_owned_account(
                    user=user,
                    account_id=payload.default_payment_account_id,
                )
                self._validate_currency(default_payment_account, payload.currency)

            card_number = mask_card_number(payload.card_number)
            account = Account(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                account_type=AccountType.CREDIT_CARD,
                currency=payload.currency,
                current_balance=ZERO,
                available_balance=payload.credit_limit,
                account_number_last4=card_number.last4,
                account_number_mask=card_number.mask,
                include_in_net_worth=True,
                include_in_safe_to_spend=False,
                notes=payload.notes,
            )
            await self.account_repository.create_account(account)
            card = CreditCard(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                account_id=account.id,
                name=payload.name.strip(),
                institution_name=payload.institution_name,
                card_number_last4=card_number.last4,
                card_number_mask=card_number.mask,
                network=payload.network,
                credit_limit=payload.credit_limit,
                billing_day=payload.billing_day,
                due_day=payload.due_day,
                interest_rate=payload.interest_rate,
                annual_fee=payload.annual_fee,
                default_payment_account_id=default_payment_account.id
                if default_payment_account
                else None,
                notes=payload.notes,
            )
            await self.repository.create_card(card)
            await self._audit(user_id=user.id, action="credit_cards.created", resource_id=card.id)
            return card

    async def list_cards(self, *, user: User, include_inactive: bool = False) -> list[CreditCard]:
        return await self.repository.list_cards(user_id=user.id, include_inactive=include_inactive)

    async def get_card(self, *, user: User, card_id: uuid.UUID) -> CreditCard:
        card = await self.repository.get_card(card_id)
        if not card or card.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Credit card not found"
            )
        return card

    async def update_card(
        self,
        *,
        user: User,
        card_id: uuid.UUID,
        payload: CreditCardUpdate,
    ) -> CreditCard:
        async with self.transaction():
            card = await self.get_card(user=user, card_id=card_id)
            update_data = payload.model_dump(exclude_unset=True)
            if "default_payment_account_id" in update_data and payload.default_payment_account_id:
                account = await self._get_owned_account(
                    user=user, account_id=payload.default_payment_account_id
                )
                self._validate_currency(account, card.account.currency)
            for key, value in update_data.items():
                setattr(card, key, value.strip() if key == "name" and value else value)
            if "name" in update_data:
                card.account.name = card.name
                card.account.updated_by = user.id
            if "credit_limit" in update_data:
                card.account.available_balance = self._available_limit(card)
                card.account.updated_by = user.id
            card.updated_by = user.id
            await self._audit(user_id=user.id, action="credit_cards.updated", resource_id=card.id)
            return card

    async def create_purchase(
        self,
        *,
        user: User,
        card_id: uuid.UUID,
        payload: CreditCardPurchaseCreate,
    ) -> MoneyTransactionRead:
        card = await self.get_card(user=user, card_id=card_id)
        self._ensure_active(card)
        self._validate_currency(card.account, payload.currency)
        result = await TransactionWorkflowService(self.db).create_expense(
            user=user,
            payload=ExpenseCreate(
                account_id=card.account_id,
                amount=payload.amount,
                currency=payload.currency,
                transaction_date=payload.transaction_date,
                description=payload.description,
                category_id=payload.category_id,
                merchant_id=payload.merchant_id,
                notes=payload.notes,
                tags=payload.tags,
            ),
        )
        await self._refresh_available_limit(user=user, card_id=card.id)
        return result

    async def create_refund(
        self,
        *,
        user: User,
        card_id: uuid.UUID,
        payload: CreditCardRefundCreate,
    ) -> MoneyTransactionRead:
        card = await self.get_card(user=user, card_id=card_id)
        self._ensure_active(card)
        self._validate_currency(card.account, payload.currency)
        result = await TransactionWorkflowService(self.db).create_refund(
            user=user,
            payload=RefundCreate(
                account_id=card.account_id,
                amount=payload.amount,
                currency=payload.currency,
                transaction_date=payload.transaction_date,
                description=payload.description,
                category_id=payload.category_id,
                merchant_id=payload.merchant_id,
                notes=payload.notes,
                tags=payload.tags,
            ),
        )
        await self._refresh_available_limit(user=user, card_id=card.id)
        return result

    async def create_payment(
        self,
        *,
        user: User,
        card_id: uuid.UUID,
        payload: CreditCardPaymentCreate,
    ) -> MoneyTransactionRead:
        card = await self.get_card(user=user, card_id=card_id)
        self._ensure_active(card)
        self._validate_currency(card.account, payload.currency)
        source_account = await self._get_owned_account(
            user=user, account_id=payload.source_account_id
        )
        self._validate_currency(source_account, payload.currency)
        result = await TransactionWorkflowService(self.db).create_transfer(
            user=user,
            payload=TransferCreate(
                source_account_id=source_account.id,
                destination_account_id=card.account_id,
                amount=payload.amount,
                currency=payload.currency,
                transaction_date=payload.transaction_date,
                description=payload.description,
                notes=payload.notes,
                tags=["credit-card-payment"],
            ),
        )
        async with self.transaction():
            payment = CreditCardPayment(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                credit_card_id=card.id,
                source_account_id=source_account.id,
                transaction_id=result.transaction.id,
                amount=payload.amount,
                currency=payload.currency,
            )
            await self.repository.create_payment(payment)
            await self._audit(
                user_id=user.id, action="credit_cards.payment_posted", resource_id=card.id
            )
        await self._refresh_available_limit(user=user, card_id=card.id)
        return result

    async def get_summary(self, *, user: User, card_id: uuid.UUID) -> CreditCardSummary:
        card = await self.get_card(user=user, card_id=card_id)
        outstanding = self._current_outstanding(card)
        available_limit = self._available_limit(card)
        utilization = ZERO
        if card.credit_limit > ZERO:
            utilization = (outstanding / card.credit_limit * Decimal("100.00")).quantize(
                Decimal("0.01")
            )
        return CreditCardSummary(
            credit_card=CreditCardRead.model_validate(card),
            currency=card.account.currency,
            credit_limit=card.credit_limit,
            current_outstanding=outstanding,
            available_limit=available_limit,
            utilization_percent=utilization,
            is_overpaid=card.account.current_balance > ZERO,
        )

    async def list_transactions(
        self, *, user: User, card_id: uuid.UUID
    ) -> CreditCardTransactionList:
        card = await self.get_card(user=user, card_id=card_id)
        transactions = await self.repository.list_card_transactions(
            user_id=user.id,
            account_id=card.account_id,
        )
        workflow_service = TransactionWorkflowService(self.db)
        return CreditCardTransactionList(
            transactions=[
                await workflow_service.get_transaction(user=user, transaction_id=transaction.id)
                for transaction in transactions
            ]
        )

    async def create_statement(
        self,
        *,
        user: User,
        card_id: uuid.UUID,
        payload: CreditCardStatementCreate,
    ) -> CreditCardStatement:
        card = await self.get_card(user=user, card_id=card_id)
        if payload.statement_start_date > payload.statement_end_date:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Statement start date must be before end date",
            )
        async with self.transaction():
            statement = CreditCardStatement(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                credit_card_id=card.id,
                statement_start_date=payload.statement_start_date,
                statement_end_date=payload.statement_end_date,
                due_date=payload.due_date,
                minimum_due=payload.minimum_due,
                notes=payload.notes,
            )
            await self.repository.create_statement(statement)
            await self._audit(
                user_id=user.id,
                action="credit_card_statements.created",
                resource_id=statement.id,
            )
            return statement

    async def list_statements(self, *, user: User, card_id: uuid.UUID) -> list[CreditCardStatement]:
        card = await self.get_card(user=user, card_id=card_id)
        return await self.repository.list_statements(user_id=user.id, card_id=card.id)

    async def get_statement_detail(
        self, *, user: User, statement_id: uuid.UUID
    ) -> CreditCardStatementDetail:
        statement = await self._get_statement(user=user, statement_id=statement_id)
        linked_transactions = await self.repository.list_statement_transactions(statement.id)
        workflow_service = TransactionWorkflowService(self.db)
        details: list[CreditCardStatementTransactionRead] = []
        for item in linked_transactions:
            money_transaction = await workflow_service.get_transaction(
                user=user,
                transaction_id=item.transaction_id,
            )
            details.append(
                CreditCardStatementTransactionRead(
                    id=item.id,
                    transaction_id=item.transaction_id,
                    amount=item.amount,
                    currency=item.currency,
                    transaction=money_transaction,
                )
            )
        remaining_due = max(statement.statement_balance - statement.amount_paid, ZERO)
        is_overdue = statement.due_date < utc_now().date() and statement.payment_status not in (
            StatementPaymentStatus.PAID,
            StatementPaymentStatus.OVERPAID,
        )
        return CreditCardStatementDetail(
            statement=CreditCardStatementRead.model_validate(statement),
            transactions=details,
            is_overdue=is_overdue,
            remaining_due=remaining_due,
        )

    async def generate_statement(
        self, *, user: User, statement_id: uuid.UUID
    ) -> CreditCardStatementDetail:
        async with self.transaction():
            statement = await self._get_statement(user=user, statement_id=statement_id)
            card = statement.credit_card
            transactions = await self.repository.list_card_transactions_for_cycle(
                user_id=user.id,
                account_id=card.account_id,
                start_date=statement.statement_start_date,
                end_date=statement.statement_end_date,
            )
            await self.repository.clear_statement_transactions(statement.id)

            statement_balance = ZERO
            workflow_service = TransactionWorkflowService(self.db)
            for transaction in transactions:
                money_transaction = await workflow_service.get_transaction(
                    user=user,
                    transaction_id=transaction.id,
                )
                split_type = (
                    money_transaction.splits[0].split_type if money_transaction.splits else None
                )
                if split_type is None or split_type.name == "TRANSFER":
                    continue

                impact = card_statement_impact(transaction, card.account_id)
                if impact == ZERO:
                    continue
                statement_balance += impact
                await self.repository.add_statement_transaction(
                    CreditCardStatementTransaction(
                        user_id=user.id,
                        created_by=user.id,
                        updated_by=user.id,
                        statement_id=statement.id,
                        transaction_id=transaction.id,
                        amount=impact,
                        currency=card.account.currency,
                    )
                )

            statement.statement_balance = max(statement_balance, ZERO)
            statement.total_due = max(statement.statement_balance - statement.amount_paid, ZERO)
            statement.payment_status = statement_payment_status(
                statement.statement_balance,
                statement.amount_paid,
            )
            statement.status = StatementStatus.GENERATED
            statement.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="credit_card_statements.generated",
                resource_id=statement.id,
            )

        return await self.get_statement_detail(user=user, statement_id=statement_id)

    async def reconcile_statement(
        self, *, user: User, statement_id: uuid.UUID
    ) -> CreditCardStatementDetail:
        async with self.transaction():
            statement = await self._get_statement(user=user, statement_id=statement_id)
            statement.status = StatementStatus.RECONCILED
            statement.reconciled_at = utc_now()
            statement.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="credit_card_statements.reconciled",
                resource_id=statement.id,
            )
        return await self.get_statement_detail(user=user, statement_id=statement_id)

    async def pay_statement(
        self,
        *,
        user: User,
        statement_id: uuid.UUID,
        payload: CreditCardStatementPaymentCreate,
    ) -> CreditCardStatementDetail:
        statement = await self._get_statement(user=user, statement_id=statement_id)
        await self.create_payment(
            user=user,
            card_id=statement.credit_card_id,
            payload=CreditCardPaymentCreate(
                source_account_id=payload.source_account_id,
                amount=payload.amount,
                currency=payload.currency,
                transaction_date=payload.transaction_date,
                description=payload.description,
                notes=payload.notes,
            ),
        )
        async with self.transaction():
            statement = await self._get_statement(user=user, statement_id=statement_id)
            statement.amount_paid += payload.amount
            statement.total_due = max(statement.statement_balance - statement.amount_paid, ZERO)
            statement.payment_status = statement_payment_status(
                statement.statement_balance,
                statement.amount_paid,
            )
            statement.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="credit_card_statements.payment_posted",
                resource_id=statement.id,
            )
        return await self.get_statement_detail(user=user, statement_id=statement_id)

    async def _refresh_available_limit(self, *, user: User, card_id: uuid.UUID) -> None:
        async with self.transaction():
            card = await self.get_card(user=user, card_id=card_id)
            card.account.available_balance = self._available_limit(card)
            card.account.updated_by = user.id

    def _current_outstanding(self, card: CreditCard) -> Decimal:
        return abs(card.account.current_balance) if card.account.current_balance < ZERO else ZERO

    def _available_limit(self, card: CreditCard) -> Decimal:
        return card.credit_limit + card.account.current_balance

    def _ensure_active(self, card: CreditCard) -> None:
        if card.account.status == AccountStatus.ARCHIVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Card account is archived"
            )

    async def _get_owned_account(self, *, user: User, account_id: uuid.UUID) -> Account:
        account = await self.account_repository.get_account(account_id)
        if not account or account.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Account not found")
        if account.status == AccountStatus.ARCHIVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Account is archived"
            )
        return account

    async def _get_statement(self, *, user: User, statement_id: uuid.UUID) -> CreditCardStatement:
        statement = await self.repository.get_statement(statement_id)
        if not statement or statement.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Credit card statement not found",
            )
        return statement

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
            resource_type="credit_card",
            user_id=user_id,
            resource_id=resource_id,
        )


class CardNumberMask:
    def __init__(self, last4: str | None, mask: str | None) -> None:
        self.last4 = last4
        self.mask = mask


def mask_card_number(card_number: str | None) -> CardNumberMask:
    if not card_number:
        return CardNumberMask(last4=None, mask=None)
    digits = "".join(character for character in card_number if character.isdigit())
    if len(digits) < 4:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Card number must contain at least four digits",
        )
    last4 = digits[-4:]
    return CardNumberMask(last4=last4, mask=f"****{last4}")


def card_statement_impact(transaction: Transaction, card_account_id: uuid.UUID) -> Decimal:
    impact = ZERO
    for entry in transaction.entries:
        if entry.account_id != card_account_id:
            continue
        if entry.side == EntrySide.CREDIT:
            impact += entry.amount
        else:
            impact -= entry.amount
    return impact


def statement_payment_status(
    statement_balance: Decimal,
    amount_paid: Decimal,
) -> StatementPaymentStatus:
    if amount_paid <= ZERO:
        return StatementPaymentStatus.UNPAID
    if amount_paid < statement_balance:
        return StatementPaymentStatus.PARTIAL
    if amount_paid == statement_balance:
        return StatementPaymentStatus.PAID
    return StatementPaymentStatus.OVERPAID
