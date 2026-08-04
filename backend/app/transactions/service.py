import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import Account, AccountStatus, AccountType
from app.accounts.repository import AccountRepository
from app.auth.models import AuditLog, User
from app.auth.repository import AuthRepository
from app.auth.security import utc_now
from app.ledger.models import (
    EntrySide,
    Transaction,
    TransactionEntry,
    TransactionStatus,
    TransactionType,
)
from app.ledger.repository import LedgerRepository
from app.ledger.schemas import TransactionRead
from app.ledger.service import LedgerService, balance_delta, validate_balanced_entries
from app.transactions.models import (
    Category,
    CategoryType,
    Merchant,
    TransactionSplit,
    WorkflowTransactionType,
)
from app.transactions.repository import SYSTEM_ACCOUNT_PREFIX, TransactionWorkflowRepository
from app.transactions.schemas import (
    CategoryCreate,
    CategoryUpdate,
    ExpenseCreate,
    IncomeCreate,
    MerchantCreate,
    MerchantUpdate,
    MoneyTransactionRead,
    RefundCreate,
    TransactionListResponse,
    TransactionSplitRead,
    TransferCreate,
)

ZERO = Decimal("0.00")


class TransactionWorkflowService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = TransactionWorkflowRepository(db)
        self.ledger_repository = LedgerRepository(db)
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

    async def create_category(self, *, user: User, payload: CategoryCreate) -> Category:
        async with self.transaction():
            category = Category(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                category_type=payload.category_type,
                color=payload.color,
                icon=payload.icon,
            )
            await self.repository.create_category(category)
            await self._audit(user_id=user.id, action="categories.created", resource_id=category.id)
            return category

    async def list_categories(
        self,
        *,
        user: User,
        include_inactive: bool = False,
        category_type: CategoryType | None = None,
    ) -> list[Category]:
        return await self.repository.list_categories(
            user_id=user.id,
            include_inactive=include_inactive,
            category_type=category_type,
        )

    async def get_category(self, *, user: User, category_id: uuid.UUID) -> Category:
        category = await self.repository.get_category(category_id)
        if not category or category.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
        return category

    async def update_category(
        self,
        *,
        user: User,
        category_id: uuid.UUID,
        payload: CategoryUpdate,
    ) -> Category:
        async with self.transaction():
            category = await self.get_category(user=user, category_id=category_id)
            for key, value in payload.model_dump(exclude_unset=True).items():
                setattr(category, key, value.strip() if key == "name" and value else value)
            category.updated_by = user.id
            await self._audit(user_id=user.id, action="categories.updated", resource_id=category.id)
            return category

    async def deactivate_category(self, *, user: User, category_id: uuid.UUID) -> Category:
        async with self.transaction():
            category = await self.get_category(user=user, category_id=category_id)
            category.is_active = False
            category.updated_by = user.id
            await self._audit(
                user_id=user.id, action="categories.deactivated", resource_id=category.id
            )
            return category

    async def create_merchant(self, *, user: User, payload: MerchantCreate) -> Merchant:
        async with self.transaction():
            merchant = Merchant(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                website=payload.website,
                notes=payload.notes,
            )
            await self.repository.create_merchant(merchant)
            await self._audit(user_id=user.id, action="merchants.created", resource_id=merchant.id)
            return merchant

    async def list_merchants(self, *, user: User, include_inactive: bool = False) -> list[Merchant]:
        return await self.repository.list_merchants(
            user_id=user.id, include_inactive=include_inactive
        )

    async def get_merchant(self, *, user: User, merchant_id: uuid.UUID) -> Merchant:
        merchant = await self.repository.get_merchant(merchant_id)
        if not merchant or merchant.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Merchant not found")
        return merchant

    async def update_merchant(
        self,
        *,
        user: User,
        merchant_id: uuid.UUID,
        payload: MerchantUpdate,
    ) -> Merchant:
        async with self.transaction():
            merchant = await self.get_merchant(user=user, merchant_id=merchant_id)
            for key, value in payload.model_dump(exclude_unset=True).items():
                setattr(merchant, key, value.strip() if key == "name" and value else value)
            merchant.updated_by = user.id
            await self._audit(user_id=user.id, action="merchants.updated", resource_id=merchant.id)
            return merchant

    async def deactivate_merchant(self, *, user: User, merchant_id: uuid.UUID) -> Merchant:
        async with self.transaction():
            merchant = await self.get_merchant(user=user, merchant_id=merchant_id)
            merchant.is_active = False
            merchant.updated_by = user.id
            await self._audit(
                user_id=user.id, action="merchants.deactivated", resource_id=merchant.id
            )
            return merchant

    async def create_income(self, *, user: User, payload: IncomeCreate) -> MoneyTransactionRead:
        async with self.transaction():
            destination = await self._get_postable_account(user=user, account_id=payload.account_id)
            self._validate_account_currency(destination, payload.currency)
            category = await self._validate_category(
                user=user,
                category_id=payload.category_id,
                expected_type=CategoryType.INCOME,
                required=False,
            )
            merchant = await self._validate_merchant(user=user, merchant_id=payload.merchant_id)
            offset = await self._get_or_create_system_account(
                user=user,
                name="income-offset",
                currency=payload.currency,
                account_type=AccountType.LIABILITY,
            )
            transaction = await self._post_workflow_transaction(
                user=user,
                transaction_date=payload.transaction_date,
                description=payload.description,
                notes=payload.notes,
                entries=[
                    _Entry(destination.id, EntrySide.DEBIT, payload.amount, payload.currency),
                    _Entry(offset.id, EntrySide.CREDIT, payload.amount, payload.currency),
                ],
                audit_action="transactions.income_posted",
            )
            await self._add_split(
                user=user,
                transaction_id=transaction.id,
                split_type=WorkflowTransactionType.INCOME,
                amount=payload.amount,
                currency=payload.currency,
                category=category,
                merchant=merchant,
                notes=payload.notes,
            )
            await self._add_tags(user=user, transaction_id=transaction.id, tags=payload.tags)
            return await self._read_money_transaction(transaction)

    async def create_expense(self, *, user: User, payload: ExpenseCreate) -> MoneyTransactionRead:
        async with self.transaction():
            source = await self._get_postable_account(user=user, account_id=payload.account_id)
            self._validate_account_currency(source, payload.currency)
            merchant = await self._validate_merchant(user=user, merchant_id=payload.merchant_id)
            offset = await self._get_or_create_system_account(
                user=user,
                name="expense-offset",
                currency=payload.currency,
                account_type=AccountType.RECEIVABLE,
            )
            transaction = await self._post_workflow_transaction(
                user=user,
                transaction_date=payload.transaction_date,
                description=payload.description,
                notes=payload.notes,
                entries=[
                    _Entry(offset.id, EntrySide.DEBIT, payload.amount, payload.currency),
                    _Entry(source.id, EntrySide.CREDIT, payload.amount, payload.currency),
                ],
                audit_action="transactions.expense_posted",
            )
            if payload.splits:
                for split in payload.splits:
                    category = await self._validate_category(
                        user=user,
                        category_id=split.category_id,
                        expected_type=CategoryType.EXPENSE,
                        required=True,
                    )
                    await self._add_split(
                        user=user,
                        transaction_id=transaction.id,
                        split_type=WorkflowTransactionType.EXPENSE,
                        amount=split.amount,
                        currency=payload.currency,
                        category=category,
                        merchant=merchant,
                        notes=split.notes,
                    )
            else:
                category = await self._validate_category(
                    user=user,
                    category_id=payload.category_id,
                    expected_type=CategoryType.EXPENSE,
                    required=True,
                )
                await self._add_split(
                    user=user,
                    transaction_id=transaction.id,
                    split_type=WorkflowTransactionType.EXPENSE,
                    amount=payload.amount,
                    currency=payload.currency,
                    category=category,
                    merchant=merchant,
                    notes=payload.notes,
                )
            await self._add_tags(user=user, transaction_id=transaction.id, tags=payload.tags)
            return await self._read_money_transaction(transaction)

    async def create_transfer(self, *, user: User, payload: TransferCreate) -> MoneyTransactionRead:
        async with self.transaction():
            source = await self._get_postable_account(
                user=user, account_id=payload.source_account_id
            )
            destination = await self._get_postable_account(
                user=user, account_id=payload.destination_account_id
            )
            self._validate_account_currency(source, payload.currency)
            self._validate_account_currency(destination, payload.currency)
            transaction = await self._post_workflow_transaction(
                user=user,
                transaction_date=payload.transaction_date,
                description=payload.description,
                notes=payload.notes,
                entries=[
                    _Entry(destination.id, EntrySide.DEBIT, payload.amount, payload.currency),
                    _Entry(source.id, EntrySide.CREDIT, payload.amount, payload.currency),
                ],
                audit_action="transactions.transfer_posted",
            )
            await self._add_split(
                user=user,
                transaction_id=transaction.id,
                split_type=WorkflowTransactionType.TRANSFER,
                amount=payload.amount,
                currency=payload.currency,
                category=None,
                merchant=None,
                notes=payload.notes,
            )
            await self._add_tags(user=user, transaction_id=transaction.id, tags=payload.tags)
            return await self._read_money_transaction(transaction)

    async def create_refund(self, *, user: User, payload: RefundCreate) -> MoneyTransactionRead:
        async with self.transaction():
            destination = await self._get_postable_account(user=user, account_id=payload.account_id)
            self._validate_account_currency(destination, payload.currency)
            category = await self._validate_category(
                user=user,
                category_id=payload.category_id,
                expected_type=CategoryType.EXPENSE,
                required=False,
            )
            merchant = await self._validate_merchant(user=user, merchant_id=payload.merchant_id)
            offset = await self._get_or_create_system_account(
                user=user,
                name="expense-offset",
                currency=payload.currency,
                account_type=AccountType.RECEIVABLE,
            )
            transaction = await self._post_workflow_transaction(
                user=user,
                transaction_date=payload.transaction_date,
                description=payload.description,
                notes=payload.notes,
                entries=[
                    _Entry(destination.id, EntrySide.DEBIT, payload.amount, payload.currency),
                    _Entry(offset.id, EntrySide.CREDIT, payload.amount, payload.currency),
                ],
                audit_action="transactions.refund_posted",
            )
            await self._add_split(
                user=user,
                transaction_id=transaction.id,
                split_type=WorkflowTransactionType.REFUND,
                amount=payload.amount,
                currency=payload.currency,
                category=category,
                merchant=merchant,
                notes=payload.notes,
            )
            await self._add_tags(user=user, transaction_id=transaction.id, tags=payload.tags)
            return await self._read_money_transaction(transaction)

    async def list_transactions(
        self,
        *,
        user: User,
        transaction_type: WorkflowTransactionType | None = None,
        category_id: uuid.UUID | None = None,
        search: str | None = None,
    ) -> TransactionListResponse:
        transactions = await self.repository.list_transactions(
            user_id=user.id,
            transaction_type=transaction_type,
            category_id=category_id,
            search=search,
        )
        return TransactionListResponse(
            transactions=[
                await self._read_money_transaction(transaction) for transaction in transactions
            ]
        )

    async def get_transaction(
        self, *, user: User, transaction_id: uuid.UUID
    ) -> MoneyTransactionRead:
        transaction = await LedgerService(self.db).get_transaction(
            user=user, transaction_id=transaction_id
        )
        return await self._read_money_transaction(transaction)

    async def reverse_transaction(
        self, *, user: User, transaction_id: uuid.UUID
    ) -> MoneyTransactionRead:
        reversal = await LedgerService(self.db).reverse_transaction(
            user=user, transaction_id=transaction_id
        )
        return await self._read_money_transaction(reversal)

    async def _post_workflow_transaction(
        self,
        *,
        user: User,
        transaction_date: date,
        description: str,
        notes: str | None,
        entries: list["_Entry"],
        audit_action: str,
    ) -> Transaction:
        accounts = await self._load_accounts_for_entries(user=user, entries=entries)
        validate_balanced_entries(entries, accounts)
        transaction = Transaction(
            user_id=user.id,
            created_by=user.id,
            updated_by=user.id,
            transaction_date=transaction_date,
            description=description.strip(),
            transaction_type=TransactionType.GENERAL,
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
                account=account, source="workflow"
            )
        await self.ledger_repository.create_transaction(transaction)
        await self._audit(user_id=user.id, action=audit_action, resource_id=transaction.id)
        await self.db.flush()
        reloaded = await self.ledger_repository.get_transaction(transaction.id)
        if reloaded is None:
            raise HTTPException(status_code=500, detail="Transaction reload failed")
        return reloaded

    async def _load_accounts_for_entries(
        self, *, user: User, entries: list["_Entry"]
    ) -> dict[uuid.UUID, Account]:
        accounts: dict[uuid.UUID, Account] = {}
        for entry in entries:
            account = await self._get_postable_account(user=user, account_id=entry.account_id)
            accounts[account.id] = account
        return accounts

    async def _get_postable_account(self, *, user: User, account_id: uuid.UUID) -> Account:
        account = await self.ledger_repository.get_account(account_id)
        if not account or account.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Account not found")
        if account.status == AccountStatus.ARCHIVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Account is archived"
            )
        return account

    async def _get_or_create_system_account(
        self,
        *,
        user: User,
        name: str,
        currency: str,
        account_type: AccountType,
    ) -> Account:
        existing = await self.repository.get_system_account(
            user_id=user.id,
            name=name,
            currency=currency,
        )
        if existing:
            return existing
        account = Account(
            user_id=user.id,
            created_by=user.id,
            updated_by=user.id,
            name=f"{SYSTEM_ACCOUNT_PREFIX}{name}:{currency}",
            account_type=account_type,
            currency=currency,
            include_in_net_worth=False,
            include_in_safe_to_spend=False,
        )
        return await self.account_repository.create_account(account)

    def _validate_account_currency(self, account: Account, currency: str) -> None:
        if account.currency != currency:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Account currency does not match transaction currency",
            )

    async def _validate_category(
        self,
        *,
        user: User,
        category_id: uuid.UUID | None,
        expected_type: CategoryType,
        required: bool,
    ) -> Category | None:
        if category_id is None:
            if required:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST, detail="Category is required"
                )
            return None
        category = await self.repository.get_category(category_id)
        if (
            not category
            or category.user_id != user.id
            or not category.is_active
            or category.category_type != expected_type
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Category not found"
            )
        return category

    async def _validate_merchant(
        self,
        *,
        user: User,
        merchant_id: uuid.UUID | None,
    ) -> Merchant | None:
        if merchant_id is None:
            return None
        merchant = await self.repository.get_merchant(merchant_id)
        if not merchant or merchant.user_id != user.id or not merchant.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Merchant not found"
            )
        return merchant

    async def _add_split(
        self,
        *,
        user: User,
        transaction_id: uuid.UUID,
        split_type: WorkflowTransactionType,
        amount: Decimal,
        currency: str,
        category: Category | None,
        merchant: Merchant | None,
        notes: str | None,
    ) -> TransactionSplit:
        return await self.repository.add_split(
            TransactionSplit(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                transaction_id=transaction_id,
                split_type=split_type,
                category_id=category.id if category else None,
                merchant_id=merchant.id if merchant else None,
                amount=amount,
                currency=currency,
                notes=notes,
            )
        )

    async def _add_tags(self, *, user: User, transaction_id: uuid.UUID, tags: list[str]) -> None:
        normalized = {tag.strip().lower() for tag in tags if tag.strip()}
        for tag_name in normalized:
            tag = await self.repository.get_or_create_tag(user_id=user.id, name=tag_name)
            await self.repository.add_transaction_tag(
                user_id=user.id,
                transaction_id=transaction_id,
                tag_id=tag.id,
            )

    async def _read_money_transaction(self, transaction: Transaction) -> MoneyTransactionRead:
        splits = await self.repository.list_splits(transaction.id)
        tags = await self.repository.list_tag_names(transaction.id)
        return MoneyTransactionRead(
            transaction=TransactionRead.model_validate(transaction),
            splits=[TransactionSplitRead.model_validate(split) for split in splits],
            tags=tags,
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
            resource_type="transaction_workflow",
            user_id=user_id,
            resource_id=resource_id,
        )


class _Entry:
    def __init__(
        self, account_id: uuid.UUID, side: EntrySide, amount: Decimal, currency: str
    ) -> None:
        self.account_id = account_id
        self.side = side
        self.amount = amount
        self.currency = currency
