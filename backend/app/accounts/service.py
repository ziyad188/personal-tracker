import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import Account, AccountStatus, AccountType, Institution
from app.accounts.repository import SYSTEM_ACCOUNT_PREFIX, AccountRepository
from app.accounts.schemas import (
    AccountBalanceRead,
    AccountCreate,
    AccountListSummary,
    AccountRead,
    AccountSummaryRead,
    AccountUpdate,
)
from app.auth.models import AuditLog, User
from app.auth.repository import AuthRepository
from app.auth.security import utc_now


@dataclass(frozen=True)
class AccountNumberMask:
    last4: str | None
    mask: str | None


class AccountService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = AccountRepository(db)
        self.auth_repository = AuthRepository(db)

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        try:
            yield
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

    async def create_account(self, *, user: User, payload: AccountCreate) -> Account:
        async with self.transaction():
            institution = await self._resolve_institution(
                user_id=user.id,
                institution_id=payload.institution_id,
                institution_name=payload.institution_name,
            )
            account_number = mask_account_number(payload.account_number)
            if payload.name.strip().startswith(SYSTEM_ACCOUNT_PREFIX):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Account name is reserved",
                )
            account = Account(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                institution_id=institution.id if institution else None,
                name=payload.name.strip(),
                account_type=payload.account_type,
                currency=payload.currency,
                current_balance=payload.current_balance,
                available_balance=payload.available_balance,
                account_number_last4=account_number.last4,
                account_number_mask=account_number.mask,
                branch=payload.branch,
                ifsc=payload.ifsc,
                minimum_balance=payload.minimum_balance,
                notes=payload.notes,
                color=payload.color,
                icon=payload.icon,
                include_in_net_worth=payload.include_in_net_worth,
                include_in_safe_to_spend=payload.include_in_safe_to_spend,
            )
            created_account = await self.repository.create_account(account)
            await self.repository.create_balance_snapshot(account=created_account, source="initial")
            await self._audit(
                user_id=user.id,
                action="accounts.created",
                resource_id=created_account.id,
            )
            return created_account

    async def list_accounts(
        self,
        *,
        user: User,
        include_archived: bool = False,
        account_type: AccountType | None = None,
    ) -> tuple[list[Account], AccountListSummary]:
        accounts = await self.repository.list_accounts(
            user_id=user.id,
            include_archived=include_archived,
            account_type=account_type,
        )
        return accounts, build_account_list_summary(accounts)

    async def get_account(self, *, user: User, account_id: uuid.UUID) -> Account:
        account = await self.repository.get_account(account_id)
        if not account or account.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found")
        return account

    async def update_account(
        self,
        *,
        user: User,
        account_id: uuid.UUID,
        payload: AccountUpdate,
    ) -> Account:
        async with self.transaction():
            account = await self.repository.get_account(account_id)
            if not account or account.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Account not found"
                )

            update_data = payload.model_dump(exclude_unset=True)
            balance_changed = "current_balance" in update_data or "available_balance" in update_data

            if "institution_id" in update_data or "institution_name" in update_data:
                institution = await self._resolve_institution(
                    user_id=user.id,
                    institution_id=payload.institution_id,
                    institution_name=payload.institution_name,
                )
                account.institution_id = institution.id if institution else None

            for field in (
                "name",
                "account_type",
                "currency",
                "current_balance",
                "available_balance",
                "branch",
                "ifsc",
                "minimum_balance",
                "notes",
                "color",
                "icon",
                "include_in_net_worth",
                "include_in_safe_to_spend",
            ):
                if field in update_data:
                    value = update_data[field]
                    setattr(account, field, value.strip() if field == "name" else value)

            if "account_number" in update_data:
                account_number = mask_account_number(payload.account_number)
                account.account_number_last4 = account_number.last4
                account.account_number_mask = account_number.mask

            account.updated_by = user.id
            await self.db.flush()
            if balance_changed:
                await self.repository.create_balance_snapshot(account=account)
            await self._audit(user_id=user.id, action="accounts.updated", resource_id=account.id)
            await self.db.refresh(account, attribute_names=["institution"])
            return account

    async def archive_account(self, *, user: User, account_id: uuid.UUID) -> Account:
        async with self.transaction():
            account = await self.repository.get_account(account_id)
            if not account or account.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Account not found"
                )

            account.status = AccountStatus.ARCHIVED
            account.archived_at = utc_now()
            account.updated_by = user.id
            await self._audit(user_id=user.id, action="accounts.archived", resource_id=account.id)
            await self.db.flush()
            await self.db.refresh(account, attribute_names=["institution"])
            return account

    async def get_balance(self, *, user: User, account_id: uuid.UUID) -> AccountBalanceRead:
        account = await self.get_account(user=user, account_id=account_id)
        latest_snapshot = await self.repository.latest_snapshot(account.id)
        return AccountBalanceRead(
            account_id=account.id,
            currency=account.currency,
            current_balance=account.current_balance,
            available_balance=account.available_balance,
            latest_snapshot_at=latest_snapshot.captured_at if latest_snapshot else None,
        )

    async def get_summary(self, *, user: User, account_id: uuid.UUID) -> AccountSummaryRead:
        account = await self.get_account(user=user, account_id=account_id)
        balance = await self.get_balance(user=user, account_id=account.id)
        snapshot_count = await self.repository.snapshot_count(account.id)
        return AccountSummaryRead(
            account=AccountRead.model_validate(account),
            balance=balance,
            snapshot_count=snapshot_count,
        )

    async def _resolve_institution(
        self,
        *,
        user_id: uuid.UUID,
        institution_id: uuid.UUID | None,
        institution_name: str | None,
    ) -> Institution | None:
        if institution_id:
            institution = await self.repository.get_institution(institution_id)
            if not institution or institution.user_id != user_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Institution not found",
                )
            return institution

        if not institution_name:
            return None

        existing = await self.repository.get_institution_by_name(
            user_id=user_id,
            name=institution_name,
        )
        if existing:
            return existing
        return await self.repository.create_institution(user_id=user_id, name=institution_name)

    async def _audit(
        self,
        *,
        user_id: uuid.UUID,
        action: str,
        resource_id: uuid.UUID,
    ) -> AuditLog:
        return await self.auth_repository.create_audit_log(
            action=action,
            resource_type="account",
            user_id=user_id,
            resource_id=resource_id,
        )


def mask_account_number(account_number: str | None) -> AccountNumberMask:
    if not account_number:
        return AccountNumberMask(last4=None, mask=None)

    digits = "".join(character for character in account_number if character.isdigit())
    if len(digits) < 4:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account number must contain at least four digits",
        )

    last4 = digits[-4:]
    return AccountNumberMask(last4=last4, mask=f"****{last4}")


def build_account_list_summary(accounts: list[Account]) -> AccountListSummary:
    by_type = {account_type: 0 for account_type in AccountType}
    active_count = 0
    archived_count = 0
    net_worth_total = Decimal("0.00")
    safe_to_spend_total = Decimal("0.00")

    for account in accounts:
        if account.status == AccountStatus.ACTIVE:
            active_count += 1
        else:
            archived_count += 1

        by_type[account.account_type] += 1
        if account.status == AccountStatus.ARCHIVED:
            continue
        if account.include_in_net_worth:
            net_worth_total += account.current_balance
        if account.include_in_safe_to_spend:
            safe_to_spend_total += account.available_balance or account.current_balance

    return AccountListSummary(
        active_count=active_count,
        archived_count=archived_count,
        net_worth_total=net_worth_total,
        safe_to_spend_total=safe_to_spend_total,
        by_type={account_type: count for account_type, count in by_type.items() if count},
    )
