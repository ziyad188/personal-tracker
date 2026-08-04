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
from app.people.models import (
    Borrowing,
    BorrowingRepayment,
    Contact,
    ContactStatus,
    PeopleLedgerStatus,
    Receivable,
    ReceivableRepayment,
)
from app.people.repository import PeopleRepository
from app.people.schemas import (
    BorrowingCreate,
    BorrowingDetail,
    BorrowingRead,
    BorrowingRepaymentCreate,
    BorrowingRepaymentRead,
    ContactCreate,
    ContactLedger,
    ContactRead,
    ContactUpdate,
    ReceivableCreate,
    ReceivableDetail,
    ReceivableExtend,
    ReceivableRead,
    ReceivableRepaymentCreate,
    ReceivableRepaymentRead,
    ReceivableWriteOffCreate,
)

ZERO = Decimal("0.00")


class PeopleService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = PeopleRepository(db)
        self.account_repository = AccountRepository(db)
        self.ledger_repository = LedgerRepository(db)
        self.auth_repository = AuthRepository(db)

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        try:
            yield
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

    async def create_contact(self, *, user: User, payload: ContactCreate) -> Contact:
        async with self.transaction():
            contact = Contact(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                email=str(payload.email) if payload.email else None,
                phone=payload.phone,
                notes=payload.notes,
            )
            await self.repository.create_contact(contact)
            await self._audit(user_id=user.id, action="contacts.created", resource_id=contact.id)
            return contact

    async def list_contacts(self, *, user: User, include_inactive: bool = False) -> list[Contact]:
        return await self.repository.list_contacts(
            user_id=user.id,
            include_inactive=include_inactive,
        )

    async def get_contact(self, *, user: User, contact_id: uuid.UUID) -> Contact:
        contact = await self.repository.get_contact(contact_id)
        if not contact or contact.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found")
        return contact

    async def update_contact(
        self,
        *,
        user: User,
        contact_id: uuid.UUID,
        payload: ContactUpdate,
    ) -> Contact:
        async with self.transaction():
            contact = await self.get_contact(user=user, contact_id=contact_id)
            update_data = payload.model_dump(exclude_unset=True)
            for key, value in update_data.items():
                if key == "email" and value is not None:
                    value = str(value)
                setattr(contact, key, value.strip() if key == "name" and value else value)
            contact.updated_by = user.id
            await self._audit(user_id=user.id, action="contacts.updated", resource_id=contact.id)
            return contact

    async def deactivate_contact(self, *, user: User, contact_id: uuid.UUID) -> Contact:
        async with self.transaction():
            contact = await self.get_contact(user=user, contact_id=contact_id)
            contact.status = ContactStatus.INACTIVE
            contact.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="contacts.deactivated",
                resource_id=contact.id,
            )
            return contact

    async def create_receivable(self, *, user: User, payload: ReceivableCreate) -> ReceivableRead:
        async with self.transaction():
            contact = await self._get_active_contact(user=user, contact_id=payload.contact_id)
            source = await self._get_postable_account(
                user=user,
                account_id=payload.source_account_id,
            )
            self._validate_currency(source, payload.currency)
            receivable_account = await self._create_people_account(
                user=user,
                contact=contact,
                kind="receivable",
                account_type=AccountType.RECEIVABLE,
                currency=payload.currency,
            )
            transaction = await self._post_transaction(
                user=user,
                transaction_date=payload.lent_on,
                description=payload.description,
                notes=payload.notes,
                entries=[
                    _Entry(
                        receivable_account.id,
                        EntrySide.DEBIT,
                        payload.amount,
                        payload.currency,
                    ),
                    _Entry(source.id, EntrySide.CREDIT, payload.amount, payload.currency),
                ],
                snapshot_source="people_receivable",
                audit_action="people.receivable_posted",
            )
            receivable = Receivable(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                contact_id=contact.id,
                account_id=receivable_account.id,
                source_account_id=source.id,
                transaction_id=transaction.id,
                principal_amount=payload.amount,
                currency=payload.currency,
                lent_on=payload.lent_on,
                due_date=payload.due_date,
                description=payload.description.strip(),
                notes=payload.notes,
            )
            await self.repository.create_receivable(receivable)
            await self._audit(
                user_id=user.id,
                action="receivables.created",
                resource_id=receivable.id,
            )
            return self._read_receivable(receivable)

    async def list_receivables(self, *, user: User) -> list[ReceivableRead]:
        receivables = await self.repository.list_receivables(user_id=user.id)
        return [self._read_receivable(receivable) for receivable in receivables]

    async def get_receivable_detail(
        self, *, user: User, receivable_id: uuid.UUID
    ) -> ReceivableDetail:
        receivable = await self._get_receivable(user=user, receivable_id=receivable_id)
        repayments = await self.repository.list_receivable_repayments(receivable.id)
        transaction = await self.ledger_repository.get_transaction(receivable.transaction_id)
        if transaction is None:
            raise HTTPException(status_code=500, detail="Receivable transaction not found")
        return ReceivableDetail(
            receivable=self._read_receivable(receivable),
            repayments=[
                ReceivableRepaymentRead.model_validate(repayment) for repayment in repayments
            ],
            transaction=TransactionRead.model_validate(transaction),
        )

    async def create_receivable_repayment(
        self,
        *,
        user: User,
        receivable_id: uuid.UUID,
        payload: ReceivableRepaymentCreate,
    ) -> ReceivableRead:
        async with self.transaction():
            receivable = await self._get_receivable(user=user, receivable_id=receivable_id)
            self._ensure_open(receivable.status)
            self._validate_record_currency(receivable.currency, payload.currency)
            remaining = receivable_remaining(receivable)
            if payload.amount > remaining:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Repayment exceeds remaining receivable",
                )
            destination = await self._get_postable_account(
                user=user,
                account_id=payload.destination_account_id,
            )
            self._validate_currency(destination, payload.currency)
            transaction = await self._post_transaction(
                user=user,
                transaction_date=payload.paid_on,
                description=f"Receivable repayment: {receivable.description}",
                notes=payload.notes,
                entries=[
                    _Entry(destination.id, EntrySide.DEBIT, payload.amount, payload.currency),
                    _Entry(
                        receivable.account_id,
                        EntrySide.CREDIT,
                        payload.amount,
                        payload.currency,
                    ),
                ],
                snapshot_source="people_receivable_repayment",
                audit_action="people.receivable_repayment_posted",
            )
            repayment = ReceivableRepayment(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                receivable_id=receivable.id,
                destination_account_id=destination.id,
                transaction_id=transaction.id,
                amount=payload.amount,
                currency=payload.currency,
                paid_on=payload.paid_on,
                notes=payload.notes,
            )
            await self.repository.create_receivable_repayment(repayment)
            receivable.amount_repaid += payload.amount
            receivable.status = people_status(receivable_remaining(receivable))
            receivable.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="receivables.repayment_created",
                resource_id=receivable.id,
            )
            return self._read_receivable(receivable)

    async def extend_receivable(
        self,
        *,
        user: User,
        receivable_id: uuid.UUID,
        payload: ReceivableExtend,
    ) -> ReceivableRead:
        async with self.transaction():
            receivable = await self._get_receivable(user=user, receivable_id=receivable_id)
            self._ensure_open(receivable.status)
            receivable.due_date = payload.due_date
            if payload.notes:
                receivable.notes = merge_notes(receivable.notes, payload.notes)
            receivable.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="receivables.extended",
                resource_id=receivable.id,
            )
            return self._read_receivable(receivable)

    async def write_off_receivable(
        self,
        *,
        user: User,
        receivable_id: uuid.UUID,
        payload: ReceivableWriteOffCreate,
    ) -> ReceivableRead:
        async with self.transaction():
            receivable = await self._get_receivable(user=user, receivable_id=receivable_id)
            self._ensure_open(receivable.status)
            write_off_amount = payload.amount or receivable_remaining(receivable)
            if write_off_amount <= ZERO or write_off_amount > receivable_remaining(receivable):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Write-off amount must be within remaining receivable",
                )
            offset = await self._create_people_account(
                user=user,
                contact=receivable.contact,
                kind="receivable-writeoff",
                account_type=AccountType.RECEIVABLE,
                currency=receivable.currency,
                include_in_net_worth=False,
            )
            await self._post_transaction(
                user=user,
                transaction_date=payload.written_off_on,
                description=f"Receivable write-off: {receivable.description}",
                notes=payload.notes,
                entries=[
                    _Entry(offset.id, EntrySide.DEBIT, write_off_amount, receivable.currency),
                    _Entry(
                        receivable.account_id,
                        EntrySide.CREDIT,
                        write_off_amount,
                        receivable.currency,
                    ),
                ],
                snapshot_source="people_receivable_writeoff",
                audit_action="people.receivable_writeoff_posted",
            )
            receivable.amount_written_off += write_off_amount
            receivable.status = (
                PeopleLedgerStatus.WRITTEN_OFF
                if receivable_remaining(receivable) == ZERO
                else PeopleLedgerStatus.PARTIAL
            )
            if payload.notes:
                receivable.notes = merge_notes(receivable.notes, payload.notes)
            receivable.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="receivables.written_off",
                resource_id=receivable.id,
            )
            return self._read_receivable(receivable)

    async def create_borrowing(self, *, user: User, payload: BorrowingCreate) -> BorrowingRead:
        async with self.transaction():
            contact = await self._get_active_contact(user=user, contact_id=payload.contact_id)
            destination = await self._get_postable_account(
                user=user,
                account_id=payload.destination_account_id,
            )
            self._validate_currency(destination, payload.currency)
            borrowing_account = await self._create_people_account(
                user=user,
                contact=contact,
                kind="borrowing",
                account_type=AccountType.LIABILITY,
                currency=payload.currency,
            )
            transaction = await self._post_transaction(
                user=user,
                transaction_date=payload.borrowed_on,
                description=payload.description,
                notes=payload.notes,
                entries=[
                    _Entry(destination.id, EntrySide.DEBIT, payload.amount, payload.currency),
                    _Entry(
                        borrowing_account.id,
                        EntrySide.CREDIT,
                        payload.amount,
                        payload.currency,
                    ),
                ],
                snapshot_source="people_borrowing",
                audit_action="people.borrowing_posted",
            )
            borrowing = Borrowing(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                contact_id=contact.id,
                account_id=borrowing_account.id,
                destination_account_id=destination.id,
                transaction_id=transaction.id,
                principal_amount=payload.amount,
                currency=payload.currency,
                borrowed_on=payload.borrowed_on,
                due_date=payload.due_date,
                description=payload.description.strip(),
                notes=payload.notes,
            )
            await self.repository.create_borrowing(borrowing)
            await self._audit(
                user_id=user.id,
                action="borrowings.created",
                resource_id=borrowing.id,
            )
            return self._read_borrowing(borrowing)

    async def list_borrowings(self, *, user: User) -> list[BorrowingRead]:
        borrowings = await self.repository.list_borrowings(user_id=user.id)
        return [self._read_borrowing(borrowing) for borrowing in borrowings]

    async def get_borrowing_detail(self, *, user: User, borrowing_id: uuid.UUID) -> BorrowingDetail:
        borrowing = await self._get_borrowing(user=user, borrowing_id=borrowing_id)
        repayments = await self.repository.list_borrowing_repayments(borrowing.id)
        transaction = await self.ledger_repository.get_transaction(borrowing.transaction_id)
        if transaction is None:
            raise HTTPException(status_code=500, detail="Borrowing transaction not found")
        return BorrowingDetail(
            borrowing=self._read_borrowing(borrowing),
            repayments=[
                BorrowingRepaymentRead.model_validate(repayment) for repayment in repayments
            ],
            transaction=TransactionRead.model_validate(transaction),
        )

    async def create_borrowing_repayment(
        self,
        *,
        user: User,
        borrowing_id: uuid.UUID,
        payload: BorrowingRepaymentCreate,
    ) -> BorrowingRead:
        async with self.transaction():
            borrowing = await self._get_borrowing(user=user, borrowing_id=borrowing_id)
            self._ensure_open(borrowing.status)
            self._validate_record_currency(borrowing.currency, payload.currency)
            remaining = borrowing_remaining(borrowing)
            if payload.amount > remaining:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Repayment exceeds remaining borrowing",
                )
            source = await self._get_postable_account(
                user=user,
                account_id=payload.source_account_id,
            )
            self._validate_currency(source, payload.currency)
            transaction = await self._post_transaction(
                user=user,
                transaction_date=payload.paid_on,
                description=f"Borrowing repayment: {borrowing.description}",
                notes=payload.notes,
                entries=[
                    _Entry(borrowing.account_id, EntrySide.DEBIT, payload.amount, payload.currency),
                    _Entry(source.id, EntrySide.CREDIT, payload.amount, payload.currency),
                ],
                snapshot_source="people_borrowing_repayment",
                audit_action="people.borrowing_repayment_posted",
            )
            repayment = BorrowingRepayment(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                borrowing_id=borrowing.id,
                source_account_id=source.id,
                transaction_id=transaction.id,
                amount=payload.amount,
                currency=payload.currency,
                paid_on=payload.paid_on,
                notes=payload.notes,
            )
            await self.repository.create_borrowing_repayment(repayment)
            borrowing.amount_repaid += payload.amount
            borrowing.status = people_status(borrowing_remaining(borrowing))
            borrowing.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="borrowings.repayment_created",
                resource_id=borrowing.id,
            )
            return self._read_borrowing(borrowing)

    async def get_contact_ledger(self, *, user: User, contact_id: uuid.UUID) -> ContactLedger:
        contact = await self.get_contact(user=user, contact_id=contact_id)
        receivables = await self.repository.list_contact_receivables(
            user_id=user.id,
            contact_id=contact.id,
        )
        borrowings = await self.repository.list_contact_borrowings(
            user_id=user.id,
            contact_id=contact.id,
        )
        receivable_reads = [self._read_receivable(item) for item in receivables]
        borrowing_reads = [self._read_borrowing(item) for item in borrowings]
        total_receivable = sum((item.remaining_amount for item in receivable_reads), ZERO)
        total_borrowed = sum((item.remaining_amount for item in borrowing_reads), ZERO)
        currency = next(
            (item.currency for item in receivable_reads),
            next((item.currency for item in borrowing_reads), None),
        )
        return ContactLedger(
            contact=ContactRead.model_validate(contact),
            receivables=receivable_reads,
            borrowings=borrowing_reads,
            total_receivable=total_receivable,
            total_borrowed=total_borrowed,
            net_position=total_receivable - total_borrowed,
            currency=currency,
        )

    async def _create_people_account(
        self,
        *,
        user: User,
        contact: Contact,
        kind: str,
        account_type: AccountType,
        currency: str,
        include_in_net_worth: bool = True,
    ) -> Account:
        account = Account(
            user_id=user.id,
            created_by=user.id,
            updated_by=user.id,
            name=f"{SYSTEM_ACCOUNT_PREFIX}{kind}:{contact.id}:{uuid.uuid4()}",
            account_type=account_type,
            currency=currency,
            current_balance=ZERO,
            available_balance=ZERO,
            include_in_net_worth=include_in_net_worth,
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

    async def _get_active_contact(self, *, user: User, contact_id: uuid.UUID) -> Contact:
        contact = await self.get_contact(user=user, contact_id=contact_id)
        if contact.status != ContactStatus.ACTIVE:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Contact is inactive",
            )
        return contact

    async def _get_receivable(self, *, user: User, receivable_id: uuid.UUID) -> Receivable:
        receivable = await self.repository.get_receivable(receivable_id)
        if not receivable or receivable.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Receivable not found",
            )
        return receivable

    async def _get_borrowing(self, *, user: User, borrowing_id: uuid.UUID) -> Borrowing:
        borrowing = await self.repository.get_borrowing(borrowing_id)
        if not borrowing or borrowing.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Borrowing not found",
            )
        return borrowing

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

    def _read_receivable(self, receivable: Receivable) -> ReceivableRead:
        remaining = receivable_remaining(receivable)
        return ReceivableRead(
            id=receivable.id,
            contact_id=receivable.contact_id,
            contact=ContactRead.model_validate(receivable.contact) if receivable.contact else None,
            account_id=receivable.account_id,
            source_account_id=receivable.source_account_id,
            transaction_id=receivable.transaction_id,
            principal_amount=receivable.principal_amount,
            amount_repaid=receivable.amount_repaid,
            amount_written_off=receivable.amount_written_off,
            remaining_amount=remaining,
            currency=receivable.currency,
            lent_on=receivable.lent_on,
            due_date=receivable.due_date,
            status=receivable.status,
            is_overdue=is_overdue(receivable.due_date, remaining, receivable.status),
            description=receivable.description,
            notes=receivable.notes,
            created_at=receivable.created_at,
            updated_at=receivable.updated_at,
        )

    def _read_borrowing(self, borrowing: Borrowing) -> BorrowingRead:
        remaining = borrowing_remaining(borrowing)
        return BorrowingRead(
            id=borrowing.id,
            contact_id=borrowing.contact_id,
            contact=ContactRead.model_validate(borrowing.contact) if borrowing.contact else None,
            account_id=borrowing.account_id,
            destination_account_id=borrowing.destination_account_id,
            transaction_id=borrowing.transaction_id,
            principal_amount=borrowing.principal_amount,
            amount_repaid=borrowing.amount_repaid,
            remaining_amount=remaining,
            currency=borrowing.currency,
            borrowed_on=borrowing.borrowed_on,
            due_date=borrowing.due_date,
            status=borrowing.status,
            is_overdue=is_overdue(borrowing.due_date, remaining, borrowing.status),
            description=borrowing.description,
            notes=borrowing.notes,
            created_at=borrowing.created_at,
            updated_at=borrowing.updated_at,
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

    def _ensure_open(self, record_status: PeopleLedgerStatus) -> None:
        if record_status in (PeopleLedgerStatus.PAID, PeopleLedgerStatus.WRITTEN_OFF):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Record is closed",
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
            resource_type="people",
            user_id=user_id,
            resource_id=resource_id,
        )


@dataclass(frozen=True)
class _Entry:
    account_id: uuid.UUID
    side: EntrySide
    amount: Decimal
    currency: str


def receivable_remaining(receivable: Receivable) -> Decimal:
    return max(
        receivable.principal_amount - receivable.amount_repaid - receivable.amount_written_off,
        ZERO,
    )


def borrowing_remaining(borrowing: Borrowing) -> Decimal:
    return max(borrowing.principal_amount - borrowing.amount_repaid, ZERO)


def people_status(remaining: Decimal) -> PeopleLedgerStatus:
    if remaining == ZERO:
        return PeopleLedgerStatus.PAID
    return PeopleLedgerStatus.PARTIAL


def is_overdue(
    due_date: date | None,
    remaining: Decimal,
    record_status: PeopleLedgerStatus,
) -> bool:
    return (
        due_date is not None
        and due_date < utc_now().date()
        and remaining > ZERO
        and record_status not in (PeopleLedgerStatus.PAID, PeopleLedgerStatus.WRITTEN_OFF)
    )


def merge_notes(existing: str | None, extra: str) -> str:
    if not existing:
        return extra
    return f"{existing}\n{extra}"
