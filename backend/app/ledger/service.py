import uuid
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from decimal import Decimal
from typing import Protocol, cast

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import Account, AccountStatus
from app.accounts.repository import AccountRepository
from app.auth.models import AuditLog, User
from app.auth.repository import AuthRepository
from app.auth.security import utc_now
from app.ledger.models import (
    EntrySide,
    Transaction,
    TransactionEntry,
    TransactionLinkType,
    TransactionStatus,
    TransactionType,
)
from app.ledger.repository import LedgerRepository
from app.ledger.schemas import (
    AccountLedgerEntriesResponse,
    TransactionCreate,
    TransactionEntryRead,
)

ZERO = Decimal("0.00")


class LedgerEntryLike(Protocol):
    account_id: uuid.UUID
    side: EntrySide
    amount: Decimal
    currency: str


class LedgerService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = LedgerRepository(db)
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

    async def create_transaction(self, *, user: User, payload: TransactionCreate) -> Transaction:
        accounts = await self._load_owned_accounts(
            user.id,
            [entry.account_id for entry in payload.entries],
        )
        validate_balanced_entries(payload.entries, accounts)

        async with self.transaction():
            transaction = Transaction(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                transaction_date=payload.transaction_date,
                description=payload.description,
                transaction_type=payload.transaction_type,
                reference=payload.reference,
                notes=payload.notes,
                status=TransactionStatus.DRAFT,
            )
            for index, entry_payload in enumerate(payload.entries, start=1):
                transaction.entries.append(
                    TransactionEntry(
                        user_id=user.id,
                        created_by=user.id,
                        updated_by=user.id,
                        account_id=entry_payload.account_id,
                        side=entry_payload.side,
                        amount=entry_payload.amount,
                        currency=entry_payload.currency,
                        memo=entry_payload.memo,
                        line_number=index,
                    )
                )
            created = await self.repository.create_transaction(transaction)
            await self._audit(
                user_id=user.id,
                action="ledger.transaction_created",
                resource_id=created.id,
            )
            return await self._reload_transaction(created.id)

    async def post_transaction(self, *, user: User, transaction_id: uuid.UUID) -> Transaction:
        async with self.transaction():
            transaction = await self.repository.get_transaction(transaction_id)
            if not transaction or transaction.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Transaction not found",
                )
            if transaction.status != TransactionStatus.DRAFT:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Only draft transactions can be posted",
                )

            accounts = await self._load_owned_accounts(
                user.id, [entry.account_id for entry in transaction.entries]
            )
            validate_balanced_entries(
                cast(Sequence[LedgerEntryLike], transaction.entries), accounts
            )

            for entry in transaction.entries:
                account = accounts[entry.account_id]
                account.current_balance += balance_delta(entry.side, entry.amount)
                if account.available_balance is not None:
                    account.available_balance += balance_delta(entry.side, entry.amount)
                account.updated_by = user.id
                await self.db.flush()
                await self.account_repository.create_balance_snapshot(
                    account=account,
                    source="ledger",
                )

            transaction.status = TransactionStatus.POSTED
            transaction.posted_at = utc_now()
            transaction.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="ledger.transaction_posted",
                resource_id=transaction.id,
            )
            await self.db.flush()
            return await self._reload_transaction(transaction.id)

    async def reverse_transaction(self, *, user: User, transaction_id: uuid.UUID) -> Transaction:
        async with self.transaction():
            original = await self.repository.get_transaction(transaction_id)
            if not original or original.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Transaction not found",
                )
            if original.status != TransactionStatus.POSTED:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Only posted transactions can be reversed",
                )

            reversal = Transaction(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                transaction_date=utc_now().date(),
                description=f"Reversal: {original.description}",
                transaction_type=TransactionType.REVERSAL,
                status=TransactionStatus.POSTED,
                reference=original.reference,
                notes=f"Reverses transaction {original.id}",
                posted_at=utc_now(),
            )
            accounts = await self._load_owned_accounts(
                user.id, [entry.account_id for entry in original.entries]
            )

            for index, entry in enumerate(original.entries, start=1):
                reversed_side = (
                    EntrySide.CREDIT if entry.side == EntrySide.DEBIT else EntrySide.DEBIT
                )
                reversal.entries.append(
                    TransactionEntry(
                        user_id=user.id,
                        created_by=user.id,
                        updated_by=user.id,
                        account_id=entry.account_id,
                        side=reversed_side,
                        amount=entry.amount,
                        currency=entry.currency,
                        memo=f"Reversal of line {entry.line_number}",
                        line_number=index,
                    )
                )
                account = accounts[entry.account_id]
                account.current_balance += balance_delta(reversed_side, entry.amount)
                if account.available_balance is not None:
                    account.available_balance += balance_delta(reversed_side, entry.amount)
                account.updated_by = user.id
                await self.db.flush()
                await self.account_repository.create_balance_snapshot(
                    account=account,
                    source="ledger_reversal",
                )

            created_reversal = await self.repository.create_transaction(reversal)
            original.status = TransactionStatus.REVERSED
            original.reversed_at = utc_now()
            original.updated_by = user.id
            await self.repository.create_link(
                user_id=user.id,
                source_transaction_id=original.id,
                target_transaction_id=created_reversal.id,
                link_type=TransactionLinkType.REVERSAL,
            )
            await self._audit(
                user_id=user.id,
                action="ledger.transaction_reversed",
                resource_id=original.id,
            )
            await self.db.flush()
            return await self._reload_transaction(created_reversal.id)

    async def get_transaction(self, *, user: User, transaction_id: uuid.UUID) -> Transaction:
        transaction = await self.repository.get_transaction(transaction_id)
        if not transaction or transaction.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Transaction not found",
            )
        return transaction

    async def list_transactions(
        self,
        *,
        user: User,
        account_id: uuid.UUID | None = None,
        transaction_status: TransactionStatus | None = None,
        limit: int = 50,
    ) -> list[Transaction]:
        if account_id is not None:
            account = await self.repository.get_account(account_id)
            if not account or account.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Account not found",
                )
        return await self.repository.list_transactions(
            user_id=user.id,
            account_id=account_id,
            status=transaction_status,
            limit=limit,
        )

    async def list_account_entries(
        self,
        *,
        user: User,
        account_id: uuid.UUID,
    ) -> AccountLedgerEntriesResponse:
        account = await self.repository.get_account(account_id)
        if not account or account.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found")
        entries = await self.repository.list_posted_entries_for_account(
            user_id=user.id,
            account_id=account_id,
        )
        running_balance = ZERO
        for entry in entries:
            running_balance += balance_delta(entry.side, entry.amount)
        return AccountLedgerEntriesResponse(
            account_id=account_id,
            entries=[TransactionEntryRead.model_validate(entry) for entry in entries],
            running_balance=running_balance,
        )

    async def _load_owned_accounts(
        self,
        user_id: uuid.UUID,
        account_ids: list[uuid.UUID],
    ) -> dict[uuid.UUID, Account]:
        unique_ids = set(account_ids)
        accounts: dict[uuid.UUID, Account] = {}
        for account_id in unique_ids:
            account = await self.repository.get_account(account_id)
            if not account or account.user_id != user_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Transaction entry account not found",
                )
            if account.status == AccountStatus.ARCHIVED:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Archived accounts cannot receive new postings",
                )
            accounts[account.id] = account
        return accounts

    async def _reload_transaction(self, transaction_id: uuid.UUID) -> Transaction:
        transaction = await self.repository.get_transaction(transaction_id)
        if transaction is None:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Transaction reload failed",
            )
        return transaction

    async def _audit(
        self,
        *,
        user_id: uuid.UUID,
        action: str,
        resource_id: uuid.UUID,
    ) -> AuditLog:
        return await self.auth_repository.create_audit_log(
            action=action,
            resource_type="transaction",
            user_id=user_id,
            resource_id=resource_id,
        )


def balance_delta(side: EntrySide, amount: Decimal) -> Decimal:
    return amount if side == EntrySide.DEBIT else -amount


def validate_balanced_entries(
    entries: Sequence[LedgerEntryLike],
    accounts: dict[uuid.UUID, Account],
) -> None:
    debit_total = ZERO
    credit_total = ZERO
    currencies: set[str] = set()

    for entry in entries:
        account_id = entry.account_id
        side = entry.side
        amount = entry.amount
        currency = entry.currency
        if account_id not in accounts:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Transaction entry account not found",
            )
        if currency != accounts[account_id].currency:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Entry currency must match account currency",
            )
        if amount <= ZERO:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Entry amounts must be positive",
            )
        currencies.add(currency)
        if side == EntrySide.DEBIT:
            debit_total += amount
        elif side == EntrySide.CREDIT:
            credit_total += amount
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid entry side",
            )

    if len(currencies) != 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Transactions must use one currency",
        )
    if debit_total != credit_total:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Transaction entries must balance",
        )
