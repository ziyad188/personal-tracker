import uuid
from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.accounts.models import Account
from app.investments.models import (
    InvestmentAccount,
    InvestmentAsset,
    InvestmentTransaction,
    InvestmentValuation,
    SipInstallment,
    SipPlan,
)
from app.ledger.models import Transaction, TransactionEntry


class InvestmentRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_investment_account(
        self, investment_account: InvestmentAccount
    ) -> InvestmentAccount:
        self.db.add(investment_account)
        await self.db.flush()
        return await self.reload_investment_account(investment_account.id)

    async def reload_investment_account(
        self, investment_account_id: uuid.UUID
    ) -> InvestmentAccount:
        investment_account = await self.get_investment_account(investment_account_id)
        if investment_account is None:
            raise RuntimeError("Investment account reload failed")
        return investment_account

    async def get_investment_account(
        self, investment_account_id: uuid.UUID
    ) -> InvestmentAccount | None:
        result = await self.db.scalars(
            select(InvestmentAccount)
            .options(selectinload(InvestmentAccount.account).selectinload(Account.institution))
            .where(InvestmentAccount.id == investment_account_id)
        )
        return result.first()

    async def list_investment_accounts(self, *, user_id: uuid.UUID) -> list[InvestmentAccount]:
        result = await self.db.scalars(
            select(InvestmentAccount)
            .options(selectinload(InvestmentAccount.account).selectinload(Account.institution))
            .where(InvestmentAccount.user_id == user_id)
            .order_by(InvestmentAccount.is_active.desc(), InvestmentAccount.name.asc())
        )
        return list(result)

    async def create_asset(self, asset: InvestmentAsset) -> InvestmentAsset:
        self.db.add(asset)
        await self.db.flush()
        return asset

    async def get_asset(self, asset_id: uuid.UUID) -> InvestmentAsset | None:
        return await self.db.get(InvestmentAsset, asset_id)

    async def list_assets(
        self, *, user_id: uuid.UUID, include_inactive: bool = False
    ) -> list[InvestmentAsset]:
        query = (
            select(InvestmentAsset)
            .where(InvestmentAsset.user_id == user_id)
            .order_by(InvestmentAsset.is_active.desc(), InvestmentAsset.name.asc())
        )
        if not include_inactive:
            query = query.where(InvestmentAsset.is_active.is_(True))
        result = await self.db.scalars(query)
        return list(result)

    async def create_transaction(self, transaction: InvestmentTransaction) -> InvestmentTransaction:
        self.db.add(transaction)
        await self.db.flush()
        return await self.reload_transaction(transaction.id)

    async def reload_transaction(self, transaction_id: uuid.UUID) -> InvestmentTransaction:
        transaction = await self.get_transaction(transaction_id)
        if transaction is None:
            raise RuntimeError("Investment transaction reload failed")
        return transaction

    async def get_transaction(self, transaction_id: uuid.UUID) -> InvestmentTransaction | None:
        result = await self.db.scalars(
            select(InvestmentTransaction)
            .options(
                selectinload(InvestmentTransaction.investment_account)
                .selectinload(InvestmentAccount.account)
                .selectinload(Account.institution),
                selectinload(InvestmentTransaction.asset),
                selectinload(InvestmentTransaction.cash_account).selectinload(Account.institution),
                selectinload(InvestmentTransaction.ledger_transaction)
                .selectinload(Transaction.entries)
                .selectinload(TransactionEntry.account)
                .selectinload(Account.institution),
            )
            .where(InvestmentTransaction.id == transaction_id)
        )
        return result.first()

    async def list_transactions(self, *, user_id: uuid.UUID) -> list[InvestmentTransaction]:
        result = await self.db.scalars(
            select(InvestmentTransaction)
            .options(
                selectinload(InvestmentTransaction.investment_account)
                .selectinload(InvestmentAccount.account)
                .selectinload(Account.institution),
                selectinload(InvestmentTransaction.asset),
                selectinload(InvestmentTransaction.cash_account).selectinload(Account.institution),
                selectinload(InvestmentTransaction.ledger_transaction)
                .selectinload(Transaction.entries)
                .selectinload(TransactionEntry.account)
                .selectinload(Account.institution),
            )
            .where(InvestmentTransaction.user_id == user_id)
            .order_by(InvestmentTransaction.transaction_date.desc())
        )
        return list(result)

    async def create_valuation(self, valuation: InvestmentValuation) -> InvestmentValuation:
        self.db.add(valuation)
        await self.db.flush()
        return await self.reload_valuation(valuation.id)

    async def reload_valuation(self, valuation_id: uuid.UUID) -> InvestmentValuation:
        valuation = await self.get_valuation(valuation_id)
        if valuation is None:
            raise RuntimeError("Investment valuation reload failed")
        return valuation

    async def get_valuation(self, valuation_id: uuid.UUID) -> InvestmentValuation | None:
        result = await self.db.scalars(
            select(InvestmentValuation)
            .options(
                selectinload(InvestmentValuation.investment_account)
                .selectinload(InvestmentAccount.account)
                .selectinload(Account.institution),
                selectinload(InvestmentValuation.asset),
            )
            .where(InvestmentValuation.id == valuation_id)
        )
        return result.first()

    async def latest_valuation(
        self,
        *,
        investment_account_id: uuid.UUID,
        asset_id: uuid.UUID,
        on_or_before: date | None = None,
    ) -> InvestmentValuation | None:
        query = (
            select(InvestmentValuation)
            .options(
                selectinload(InvestmentValuation.investment_account)
                .selectinload(InvestmentAccount.account)
                .selectinload(Account.institution),
                selectinload(InvestmentValuation.asset),
            )
            .where(
                InvestmentValuation.investment_account_id == investment_account_id,
                InvestmentValuation.asset_id == asset_id,
            )
            .order_by(InvestmentValuation.valuation_date.desc())
            .limit(1)
        )
        if on_or_before is not None:
            query = query.where(InvestmentValuation.valuation_date <= on_or_before)
        result = await self.db.scalars(query)
        return result.first()

    async def create_sip(self, sip: SipPlan) -> SipPlan:
        self.db.add(sip)
        await self.db.flush()
        return await self.reload_sip(sip.id)

    async def get_sip(self, sip_id: uuid.UUID) -> SipPlan | None:
        result = await self.db.scalars(
            select(SipPlan)
            .options(
                selectinload(SipPlan.investment_account)
                .selectinload(InvestmentAccount.account)
                .selectinload(Account.institution),
                selectinload(SipPlan.asset),
                selectinload(SipPlan.source_account).selectinload(Account.institution),
                selectinload(SipPlan.installments),
            )
            .where(SipPlan.id == sip_id)
        )
        return result.first()

    async def reload_sip(self, sip_id: uuid.UUID) -> SipPlan:
        sip = await self.get_sip(sip_id)
        if sip is None:
            raise RuntimeError("SIP reload failed")
        return sip

    async def list_sips(self, *, user_id: uuid.UUID) -> list[SipPlan]:
        result = await self.db.scalars(
            select(SipPlan)
            .options(
                selectinload(SipPlan.investment_account)
                .selectinload(InvestmentAccount.account)
                .selectinload(Account.institution),
                selectinload(SipPlan.asset),
                selectinload(SipPlan.source_account).selectinload(Account.institution),
                selectinload(SipPlan.installments),
            )
            .where(SipPlan.user_id == user_id)
            .order_by(SipPlan.status.asc(), SipPlan.next_due_date.asc())
        )
        return list(result)

    async def get_sip_installment(
        self, *, sip_plan_id: uuid.UUID, due_date: date
    ) -> SipInstallment | None:
        result = await self.db.scalars(
            select(SipInstallment).where(
                SipInstallment.sip_plan_id == sip_plan_id,
                SipInstallment.due_date == due_date,
            )
        )
        return result.first()

    async def create_sip_installment(self, installment: SipInstallment) -> SipInstallment:
        self.db.add(installment)
        await self.db.flush()
        return installment
