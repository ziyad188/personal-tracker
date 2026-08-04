import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.accounts.models import (
    Account,
    AccountBalanceSnapshot,
    AccountStatus,
    AccountType,
    Institution,
)

SYSTEM_ACCOUNT_PREFIX = "__system__:"


class AccountRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_account(self, account_id: uuid.UUID) -> Account | None:
        result = await self.db.scalars(
            select(Account)
            .options(selectinload(Account.institution))
            .where(Account.id == account_id)
        )
        return result.first()

    async def list_accounts(
        self,
        *,
        user_id: uuid.UUID,
        include_archived: bool,
        account_type: AccountType | None = None,
    ) -> list[Account]:
        query = (
            select(Account)
            .options(selectinload(Account.institution))
            .where(Account.user_id == user_id)
            .order_by(Account.status.asc(), Account.name.asc())
        )
        if not include_archived:
            query = query.where(Account.status == AccountStatus.ACTIVE)
        query = query.where(Account.name.not_like(f"{SYSTEM_ACCOUNT_PREFIX}%"))
        if account_type:
            query = query.where(Account.account_type == account_type)

        result = await self.db.scalars(query)
        return list(result)

    async def create_institution(self, *, user_id: uuid.UUID, name: str) -> Institution:
        institution = Institution(
            user_id=user_id,
            created_by=user_id,
            updated_by=user_id,
            name=name,
        )
        self.db.add(institution)
        await self.db.flush()
        return institution

    async def get_institution(self, institution_id: uuid.UUID) -> Institution | None:
        return await self.db.get(Institution, institution_id)

    async def get_institution_by_name(self, *, user_id: uuid.UUID, name: str) -> Institution | None:
        result = await self.db.scalars(
            select(Institution).where(
                Institution.user_id == user_id,
                func.lower(Institution.name) == name.lower(),
            )
        )
        return result.first()

    async def create_account(self, account: Account) -> Account:
        self.db.add(account)
        await self.db.flush()
        await self.db.refresh(account, attribute_names=["institution"])
        return account

    async def create_balance_snapshot(
        self,
        *,
        account: Account,
        source: str = "manual",
    ) -> AccountBalanceSnapshot:
        snapshot = AccountBalanceSnapshot(
            user_id=account.user_id,
            created_by=account.updated_by,
            updated_by=account.updated_by,
            account_id=account.id,
            current_balance=account.current_balance,
            available_balance=account.available_balance,
            captured_at=account.updated_at,
            source=source,
        )
        self.db.add(snapshot)
        await self.db.flush()
        return snapshot

    async def latest_snapshot(self, account_id: uuid.UUID) -> AccountBalanceSnapshot | None:
        result = await self.db.scalars(
            select(AccountBalanceSnapshot)
            .where(AccountBalanceSnapshot.account_id == account_id)
            .order_by(AccountBalanceSnapshot.captured_at.desc())
            .limit(1)
        )
        return result.first()

    async def snapshot_count(self, account_id: uuid.UUID) -> int:
        count = await self.db.scalar(
            select(func.count(AccountBalanceSnapshot.id)).where(
                AccountBalanceSnapshot.account_id == account_id
            )
        )
        return int(count or 0)
