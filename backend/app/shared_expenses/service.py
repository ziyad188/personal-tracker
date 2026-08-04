import uuid
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import cast

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import Account, AccountStatus, AccountType
from app.accounts.repository import SYSTEM_ACCOUNT_PREFIX, AccountRepository
from app.auth.models import AuditLog, User
from app.auth.repository import AuthRepository
from app.auth.security import utc_now
from app.ledger.models import EntrySide, Transaction, TransactionEntry, TransactionStatus
from app.ledger.repository import LedgerRepository
from app.ledger.schemas import TransactionRead
from app.ledger.service import LedgerEntryLike, balance_delta, validate_balanced_entries
from app.people.models import Contact, ContactStatus
from app.people.repository import PeopleRepository
from app.people.schemas import ContactRead
from app.shared_expenses.models import (
    Reimbursement,
    SharedExpense,
    SharedExpenseParticipant,
    SharedExpenseStatus,
)
from app.shared_expenses.repository import SharedExpenseRepository
from app.shared_expenses.schemas import (
    ReimbursementCreate,
    ReimbursementRead,
    SharedExpenseCreate,
    SharedExpenseDetail,
    SharedExpenseParticipantRead,
    SharedExpenseRead,
)
from app.transactions.models import (
    Category,
    CategoryType,
    Merchant,
    TransactionSplit,
    WorkflowTransactionType,
)
from app.transactions.repository import TransactionWorkflowRepository
from app.transactions.schemas import CategoryRead, MerchantRead

ZERO = Decimal("0.00")


class SharedExpenseService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = SharedExpenseRepository(db)
        self.account_repository = AccountRepository(db)
        self.people_repository = PeopleRepository(db)
        self.ledger_repository = LedgerRepository(db)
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

    async def create_shared_expense(
        self,
        *,
        user: User,
        payload: SharedExpenseCreate,
    ) -> SharedExpenseRead:
        async with self.transaction():
            payer = await self._get_postable_account(user=user, account_id=payload.payer_account_id)
            self._validate_currency(payer, payload.currency)
            category = await self._get_expense_category(user=user, category_id=payload.category_id)
            merchant = await self._get_merchant(user=user, merchant_id=payload.merchant_id)
            participant_total = sum(
                participant.share_amount for participant in payload.participants
            )
            expense_offset = await self._get_or_create_expense_offset(
                user=user,
                currency=payload.currency,
            )
            participant_records: list[tuple[Contact, Account, Decimal, str | None]] = []
            entries = [
                _Entry(
                    expense_offset.id,
                    EntrySide.DEBIT,
                    payload.user_share_amount,
                    payload.currency,
                )
            ]
            seen_contacts: set[uuid.UUID] = set()
            for participant in payload.participants:
                if participant.contact_id in seen_contacts:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Participant contacts must be unique",
                    )
                seen_contacts.add(participant.contact_id)
                contact = await self._get_active_contact(
                    user=user,
                    contact_id=participant.contact_id,
                )
                receivable_account = await self._create_shared_receivable_account(
                    user=user,
                    contact=contact,
                    currency=payload.currency,
                )
                participant_records.append(
                    (
                        contact,
                        receivable_account,
                        participant.share_amount,
                        participant.notes,
                    )
                )
                entries.append(
                    _Entry(
                        receivable_account.id,
                        EntrySide.DEBIT,
                        participant.share_amount,
                        payload.currency,
                    )
                )
            entries.append(
                _Entry(payer.id, EntrySide.CREDIT, payload.total_amount, payload.currency)
            )
            transaction = await self._post_transaction(
                user=user,
                description=payload.description,
                transaction_date=payload.expense_date,
                notes=payload.notes,
                entries=entries,
                snapshot_source="shared_expense",
                audit_action="shared_expenses.transaction_posted",
            )
            await self.transaction_repository.add_split(
                TransactionSplit(
                    user_id=user.id,
                    created_by=user.id,
                    updated_by=user.id,
                    transaction_id=transaction.id,
                    category_id=category.id,
                    merchant_id=merchant.id if merchant else None,
                    split_type=WorkflowTransactionType.EXPENSE,
                    amount=payload.user_share_amount,
                    currency=payload.currency,
                    notes=payload.notes,
                )
            )
            shared_expense = SharedExpense(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                payer_account_id=payer.id,
                transaction_id=transaction.id,
                category_id=category.id,
                merchant_id=merchant.id if merchant else None,
                total_amount=payload.total_amount,
                user_share_amount=payload.user_share_amount,
                participant_share_amount=participant_total,
                currency=payload.currency,
                expense_date=payload.expense_date,
                description=payload.description.strip(),
                notes=payload.notes,
            )
            for contact, account, share_amount, notes in participant_records:
                shared_expense.participants.append(
                    SharedExpenseParticipant(
                        user_id=user.id,
                        created_by=user.id,
                        updated_by=user.id,
                        contact_id=contact.id,
                        receivable_account_id=account.id,
                        share_amount=share_amount,
                        currency=payload.currency,
                        notes=notes,
                    )
                )
            await self.repository.create_shared_expense(shared_expense)
            await self._audit(
                user_id=user.id,
                action="shared_expenses.created",
                resource_id=shared_expense.id,
            )
            await self.db.flush()
            reloaded = await self._get_shared_expense(
                user=user,
                shared_expense_id=shared_expense.id,
            )
            return self._read_shared_expense(reloaded)

    async def list_shared_expenses(self, *, user: User) -> list[SharedExpenseRead]:
        shared_expenses = await self.repository.list_shared_expenses(user_id=user.id)
        return [self._read_shared_expense(item) for item in shared_expenses]

    async def get_shared_expense_detail(
        self,
        *,
        user: User,
        shared_expense_id: uuid.UUID,
    ) -> SharedExpenseDetail:
        shared_expense = await self._get_shared_expense(
            user=user,
            shared_expense_id=shared_expense_id,
        )
        reimbursements = await self.repository.list_reimbursements(shared_expense.id)
        transaction = await self.ledger_repository.get_transaction(shared_expense.transaction_id)
        if transaction is None:
            raise HTTPException(status_code=500, detail="Shared expense transaction not found")
        return SharedExpenseDetail(
            shared_expense=self._read_shared_expense(shared_expense),
            reimbursements=[
                ReimbursementRead.model_validate(reimbursement) for reimbursement in reimbursements
            ],
            transaction=TransactionRead.model_validate(transaction),
        )

    async def create_reimbursement(
        self,
        *,
        user: User,
        shared_expense_id: uuid.UUID,
        payload: ReimbursementCreate,
    ) -> SharedExpenseRead:
        async with self.transaction():
            shared_expense = await self._get_shared_expense(
                user=user,
                shared_expense_id=shared_expense_id,
            )
            participant = await self._get_participant(
                user=user,
                participant_id=payload.participant_id,
            )
            if participant.shared_expense_id != shared_expense.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Participant does not belong to shared expense",
                )
            self._ensure_open(participant.status)
            self._validate_record_currency(shared_expense.currency, payload.currency)
            destination = await self._get_postable_account(
                user=user,
                account_id=payload.destination_account_id,
            )
            self._validate_currency(destination, payload.currency)
            remaining = participant_remaining(participant)
            if payload.amount > remaining:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Reimbursement exceeds participant remaining amount",
                )
            transaction = await self._post_transaction(
                user=user,
                description=f"Shared reimbursement: {shared_expense.description}",
                transaction_date=payload.paid_on,
                notes=payload.notes,
                entries=[
                    _Entry(destination.id, EntrySide.DEBIT, payload.amount, payload.currency),
                    _Entry(
                        participant.receivable_account_id,
                        EntrySide.CREDIT,
                        payload.amount,
                        payload.currency,
                    ),
                ],
                snapshot_source="shared_expense_reimbursement",
                audit_action="shared_expenses.reimbursement_posted",
            )
            reimbursement = Reimbursement(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                shared_expense_id=shared_expense.id,
                participant_id=participant.id,
                destination_account_id=destination.id,
                transaction_id=transaction.id,
                amount=payload.amount,
                currency=payload.currency,
                paid_on=payload.paid_on,
                notes=payload.notes,
            )
            await self.repository.create_reimbursement(reimbursement)
            participant.amount_reimbursed += payload.amount
            participant.status = shared_status(participant_remaining(participant))
            participant.updated_by = user.id
            shared_expense.amount_reimbursed += payload.amount
            shared_expense.status = shared_status(
                shared_expense.participant_share_amount - shared_expense.amount_reimbursed
            )
            shared_expense.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="shared_expenses.reimbursement_created",
                resource_id=shared_expense.id,
            )
            return self._read_shared_expense(shared_expense)

    async def _get_shared_expense(
        self,
        *,
        user: User,
        shared_expense_id: uuid.UUID,
    ) -> SharedExpense:
        shared_expense = await self.repository.get_shared_expense(shared_expense_id)
        if not shared_expense or shared_expense.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Shared expense not found",
            )
        return shared_expense

    async def _get_participant(
        self,
        *,
        user: User,
        participant_id: uuid.UUID,
    ) -> SharedExpenseParticipant:
        participant = await self.repository.get_participant(participant_id)
        if not participant or participant.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Shared expense participant not found",
            )
        return participant

    async def _get_postable_account(self, *, user: User, account_id: uuid.UUID) -> Account:
        account = await self.account_repository.get_account(account_id)
        if not account or account.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Account not found")
        if account.status == AccountStatus.ARCHIVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Account is archived",
            )
        return account

    async def _get_active_contact(self, *, user: User, contact_id: uuid.UUID) -> Contact:
        contact = await self.people_repository.get_contact(contact_id)
        if not contact or contact.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Contact not found")
        if contact.status != ContactStatus.ACTIVE:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Contact is inactive",
            )
        return contact

    async def _get_expense_category(self, *, user: User, category_id: uuid.UUID) -> Category:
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
        return category

    async def _get_merchant(self, *, user: User, merchant_id: uuid.UUID | None) -> Merchant | None:
        if merchant_id is None:
            return None
        merchant = await self.transaction_repository.get_merchant(merchant_id)
        if not merchant or merchant.user_id != user.id or not merchant.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Merchant not found",
            )
        return merchant

    async def _get_or_create_expense_offset(self, *, user: User, currency: str) -> Account:
        existing = await self.transaction_repository.get_system_account(
            user_id=user.id,
            name="expense-offset",
            currency=currency,
        )
        if existing:
            return existing
        account = Account(
            user_id=user.id,
            created_by=user.id,
            updated_by=user.id,
            name=f"{SYSTEM_ACCOUNT_PREFIX}expense-offset:{currency}",
            account_type=AccountType.RECEIVABLE,
            currency=currency,
            current_balance=ZERO,
            available_balance=ZERO,
            include_in_net_worth=False,
            include_in_safe_to_spend=False,
        )
        await self.account_repository.create_account(account)
        await self.account_repository.create_balance_snapshot(account=account, source="initial")
        return account

    async def _create_shared_receivable_account(
        self,
        *,
        user: User,
        contact: Contact,
        currency: str,
    ) -> Account:
        account = Account(
            user_id=user.id,
            created_by=user.id,
            updated_by=user.id,
            name=f"{SYSTEM_ACCOUNT_PREFIX}shared-receivable:{contact.id}:{uuid.uuid4()}",
            account_type=AccountType.RECEIVABLE,
            currency=currency,
            current_balance=ZERO,
            available_balance=ZERO,
            include_in_net_worth=True,
            include_in_safe_to_spend=False,
        )
        await self.account_repository.create_account(account)
        await self.account_repository.create_balance_snapshot(account=account, source="initial")
        return account

    async def _post_transaction(
        self,
        *,
        user: User,
        transaction_date: date,
        description: str,
        notes: str | None,
        entries: list["_Entry"],
        snapshot_source: str,
        audit_action: str,
    ) -> Transaction:
        accounts = await self._load_accounts_for_entries(user=user, entries=entries)
        validate_balanced_entries(cast(Sequence[LedgerEntryLike], entries), accounts)
        transaction = Transaction(
            user_id=user.id,
            created_by=user.id,
            updated_by=user.id,
            transaction_date=transaction_date,
            description=description.strip(),
            status=TransactionStatus.POSTED,
            notes=notes,
            posted_at=utc_now(),
        )
        for index, entry in enumerate(entries, start=1):
            transaction.entries.append(
                TransactionEntry(
                    user_id=user.id,
                    created_by=user.id,
                    updated_by=user.id,
                    account_id=entry.account_id,
                    side=entry.side,
                    amount=entry.amount,
                    currency=entry.currency,
                    line_number=index,
                )
            )
            account = accounts[entry.account_id]
            account.current_balance += balance_delta(entry.side, entry.amount)
            if account.available_balance is not None:
                account.available_balance += balance_delta(entry.side, entry.amount)
            account.updated_by = user.id
            await self.db.flush()
            await self.account_repository.create_balance_snapshot(
                account=account,
                source=snapshot_source,
            )
        await self.ledger_repository.create_transaction(transaction)
        await self._audit(user_id=user.id, action=audit_action, resource_id=transaction.id)
        await self.db.flush()
        reloaded = await self.ledger_repository.get_transaction(transaction.id)
        if reloaded is None:
            raise HTTPException(status_code=500, detail="Transaction reload failed")
        return reloaded

    async def _load_accounts_for_entries(
        self,
        *,
        user: User,
        entries: Sequence["_Entry"],
    ) -> dict[uuid.UUID, Account]:
        accounts: dict[uuid.UUID, Account] = {}
        for account_id in {entry.account_id for entry in entries}:
            account = await self.account_repository.get_account(account_id)
            if not account or account.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Transaction entry account not found",
                )
            if account.status == AccountStatus.ARCHIVED:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Archived accounts cannot be posted",
                )
            accounts[account_id] = account
        return accounts

    def _read_shared_expense(self, shared_expense: SharedExpense) -> SharedExpenseRead:
        remaining = max(
            shared_expense.participant_share_amount - shared_expense.amount_reimbursed,
            ZERO,
        )
        return SharedExpenseRead(
            id=shared_expense.id,
            payer_account_id=shared_expense.payer_account_id,
            transaction_id=shared_expense.transaction_id,
            category_id=shared_expense.category_id,
            category=CategoryRead.model_validate(shared_expense.category)
            if shared_expense.category
            else None,
            merchant_id=shared_expense.merchant_id,
            merchant=MerchantRead.model_validate(shared_expense.merchant)
            if shared_expense.merchant
            else None,
            total_amount=shared_expense.total_amount,
            user_share_amount=shared_expense.user_share_amount,
            participant_share_amount=shared_expense.participant_share_amount,
            amount_reimbursed=shared_expense.amount_reimbursed,
            remaining_reimbursement_amount=remaining,
            currency=shared_expense.currency,
            expense_date=shared_expense.expense_date,
            description=shared_expense.description,
            status=shared_expense.status,
            notes=shared_expense.notes,
            participants=[
                self._read_participant(participant) for participant in shared_expense.participants
            ],
            created_at=shared_expense.created_at,
            updated_at=shared_expense.updated_at,
        )

    def _read_participant(
        self,
        participant: SharedExpenseParticipant,
    ) -> SharedExpenseParticipantRead:
        return SharedExpenseParticipantRead(
            id=participant.id,
            shared_expense_id=participant.shared_expense_id,
            contact_id=participant.contact_id,
            contact=ContactRead.model_validate(participant.contact)
            if participant.contact
            else None,
            receivable_account_id=participant.receivable_account_id,
            share_amount=participant.share_amount,
            amount_reimbursed=participant.amount_reimbursed,
            remaining_amount=participant_remaining(participant),
            currency=participant.currency,
            status=participant.status,
            notes=participant.notes,
            created_at=participant.created_at,
            updated_at=participant.updated_at,
        )

    def _validate_currency(self, account: Account, currency: str) -> None:
        if account.currency != currency:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Currency does not match account currency",
            )

    def _validate_record_currency(self, expected: str, actual: str) -> None:
        if expected != actual:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Currency does not match record currency",
            )

    def _ensure_open(self, record_status: SharedExpenseStatus) -> None:
        if record_status == SharedExpenseStatus.SETTLED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Record is settled",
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
            resource_type="shared_expense",
            user_id=user_id,
            resource_id=resource_id,
        )


@dataclass(frozen=True)
class _Entry:
    account_id: uuid.UUID
    side: EntrySide
    amount: Decimal
    currency: str


def participant_remaining(participant: SharedExpenseParticipant) -> Decimal:
    return max(participant.share_amount - participant.amount_reimbursed, ZERO)


def shared_status(remaining: Decimal) -> SharedExpenseStatus:
    if remaining == ZERO:
        return SharedExpenseStatus.SETTLED
    return SharedExpenseStatus.PARTIAL
