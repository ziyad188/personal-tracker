import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import Account, AccountStatus, AccountType
from app.accounts.repository import AccountRepository
from app.auth.models import AuditLog, User
from app.auth.repository import AuthRepository
from app.auth.security import utc_now
from app.investments.models import (
    InvestmentAccount,
    InvestmentAsset,
    InvestmentTransaction,
    InvestmentTransactionType,
    InvestmentValuation,
    SipFrequency,
    SipInstallment,
    SipInstallmentStatus,
    SipPlan,
)
from app.investments.repository import InvestmentRepository
from app.investments.schemas import (
    InvestmentAccountCreate,
    InvestmentAccountRead,
    InvestmentAssetCreate,
    InvestmentAssetRead,
    InvestmentAssetUpdate,
    InvestmentContributionCreate,
    InvestmentRedemptionCreate,
    InvestmentTransactionRead,
    InvestmentValuationCreate,
    InvestmentValuationRead,
    PortfolioHoldingRead,
    PortfolioSummaryRead,
    SipCreate,
    SipInstallmentCreate,
    SipRead,
    SipUpdate,
)
from app.ledger.models import (
    EntrySide,
    Transaction,
    TransactionEntry,
    TransactionStatus,
    TransactionType,
)
from app.ledger.repository import LedgerRepository
from app.ledger.service import balance_delta, validate_balanced_entries

ZERO = Decimal("0.00")


@dataclass
class HoldingAccumulator:
    investment_account: InvestmentAccount
    asset: InvestmentAsset
    units: Decimal = ZERO
    total_contributed: Decimal = ZERO
    total_redeemed: Decimal = ZERO
    latest_price: Decimal | None = None


class InvestmentService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = InvestmentRepository(db)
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

    async def create_investment_account(
        self, *, user: User, payload: InvestmentAccountCreate
    ) -> InvestmentAccountRead:
        async with self.transaction():
            account = Account(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                account_type=AccountType.INVESTMENT,
                currency=payload.currency,
                current_balance=ZERO,
                available_balance=ZERO,
                include_in_net_worth=True,
                include_in_safe_to_spend=False,
                notes=payload.notes,
            )
            await self.account_repository.create_account(account)
            await self.account_repository.create_balance_snapshot(account=account, source="initial")
            investment_account = InvestmentAccount(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                account_id=account.id,
                name=payload.name.strip(),
                provider=payload.provider,
                currency=payload.currency,
                notes=payload.notes,
            )
            created = await self.repository.create_investment_account(investment_account)
            await self._audit(
                user_id=user.id,
                action="investments.account_created",
                resource_id=created.id,
            )
            return InvestmentAccountRead.model_validate(created)

    async def list_investment_accounts(self, *, user: User) -> list[InvestmentAccountRead]:
        accounts = await self.repository.list_investment_accounts(user_id=user.id)
        return [InvestmentAccountRead.model_validate(account) for account in accounts]

    async def create_asset(
        self, *, user: User, payload: InvestmentAssetCreate
    ) -> InvestmentAssetRead:
        async with self.transaction():
            asset = InvestmentAsset(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                asset_type=payload.asset_type,
                symbol=payload.symbol,
                isin=payload.isin,
                currency=payload.currency,
                notes=payload.notes,
            )
            await self.repository.create_asset(asset)
            await self._audit(
                user_id=user.id,
                action="investments.asset_created",
                resource_id=asset.id,
            )
            return InvestmentAssetRead.model_validate(asset)

    async def list_assets(
        self, *, user: User, include_inactive: bool = False
    ) -> list[InvestmentAssetRead]:
        assets = await self.repository.list_assets(
            user_id=user.id,
            include_inactive=include_inactive,
        )
        return [InvestmentAssetRead.model_validate(asset) for asset in assets]

    async def update_asset(
        self,
        *,
        user: User,
        asset_id: uuid.UUID,
        payload: InvestmentAssetUpdate,
    ) -> InvestmentAssetRead:
        async with self.transaction():
            asset = await self._get_asset(user=user, asset_id=asset_id, active_required=False)
            for field, value in payload.model_dump(exclude_unset=True).items():
                setattr(asset, field, value.strip() if isinstance(value, str) else value)
            asset.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="investments.asset_updated",
                resource_id=asset.id,
            )
            return InvestmentAssetRead.model_validate(asset)

    async def deactivate_asset(self, *, user: User, asset_id: uuid.UUID) -> InvestmentAssetRead:
        async with self.transaction():
            asset = await self._get_asset(user=user, asset_id=asset_id, active_required=False)
            asset.is_active = False
            asset.updated_by = user.id
            await self._audit(
                user_id=user.id,
                action="investments.asset_deactivated",
                resource_id=asset.id,
            )
            return InvestmentAssetRead.model_validate(asset)

    async def create_contribution(
        self, *, user: User, payload: InvestmentContributionCreate
    ) -> InvestmentTransactionRead:
        async with self.transaction():
            investment_account = await self._get_investment_account(
                user=user, investment_account_id=payload.investment_account_id
            )
            asset = await self._get_asset(user=user, asset_id=payload.asset_id)
            source_account = await self._get_postable_account(
                user=user, account_id=payload.source_account_id
            )
            self._validate_currency(payload.currency, investment_account, asset, source_account)
            ledger_transaction = await self._post_cash_transfer(
                user=user,
                source_account=source_account,
                destination_account=investment_account.account,
                amount=payload.amount,
                currency=payload.currency,
                description=f"Investment contribution: {asset.name}",
                transaction_date=payload.transaction_date,
                notes=payload.notes,
                audit_action="investments.contribution_posted",
            )
            investment_transaction = InvestmentTransaction(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                investment_account_id=investment_account.id,
                asset_id=asset.id,
                cash_account_id=source_account.id,
                ledger_transaction_id=ledger_transaction.id,
                transaction_type=InvestmentTransactionType.CONTRIBUTION,
                transaction_date=payload.transaction_date,
                amount=payload.amount,
                units=payload.units,
                price_per_unit=payload.price_per_unit,
                fees=payload.fees,
                currency=payload.currency,
                notes=payload.notes,
            )
            created = await self.repository.create_transaction(investment_transaction)
            await self._audit(
                user_id=user.id,
                action="investments.contribution_created",
                resource_id=created.id,
            )
            return InvestmentTransactionRead.model_validate(created)

    async def create_redemption(
        self, *, user: User, payload: InvestmentRedemptionCreate
    ) -> InvestmentTransactionRead:
        async with self.transaction():
            investment_account = await self._get_investment_account(
                user=user, investment_account_id=payload.investment_account_id
            )
            asset = await self._get_asset(user=user, asset_id=payload.asset_id)
            destination_account = await self._get_postable_account(
                user=user, account_id=payload.destination_account_id
            )
            self._validate_currency(
                payload.currency,
                investment_account,
                asset,
                destination_account,
            )
            await self._ensure_redeemable_units(
                user=user,
                investment_account_id=investment_account.id,
                asset_id=asset.id,
                units=payload.units,
            )
            ledger_transaction = await self._post_cash_transfer(
                user=user,
                source_account=investment_account.account,
                destination_account=destination_account,
                amount=payload.amount,
                currency=payload.currency,
                description=f"Investment redemption: {asset.name}",
                transaction_date=payload.transaction_date,
                notes=payload.notes,
                audit_action="investments.redemption_posted",
            )
            investment_transaction = InvestmentTransaction(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                investment_account_id=investment_account.id,
                asset_id=asset.id,
                cash_account_id=destination_account.id,
                ledger_transaction_id=ledger_transaction.id,
                transaction_type=InvestmentTransactionType.REDEMPTION,
                transaction_date=payload.transaction_date,
                amount=payload.amount,
                units=payload.units,
                price_per_unit=payload.price_per_unit,
                fees=payload.fees,
                currency=payload.currency,
                notes=payload.notes,
            )
            created = await self.repository.create_transaction(investment_transaction)
            await self._audit(
                user_id=user.id,
                action="investments.redemption_created",
                resource_id=created.id,
            )
            return InvestmentTransactionRead.model_validate(created)

    async def create_valuation(
        self, *, user: User, payload: InvestmentValuationCreate
    ) -> InvestmentValuationRead:
        async with self.transaction():
            investment_account = await self._get_investment_account(
                user=user, investment_account_id=payload.investment_account_id
            )
            asset = await self._get_asset(user=user, asset_id=payload.asset_id)
            market_value = payload.market_value
            if market_value is None:
                if payload.units is None or payload.price_per_unit is None:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Valuation requires market value or units and price per unit",
                    )
                market_value = payload.units * payload.price_per_unit
            valuation = InvestmentValuation(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                investment_account_id=investment_account.id,
                asset_id=asset.id,
                valuation_date=payload.valuation_date,
                units=payload.units,
                price_per_unit=payload.price_per_unit,
                market_value=market_value,
                notes=payload.notes,
            )
            created = await self.repository.create_valuation(valuation)
            await self._audit(
                user_id=user.id,
                action="investments.valuation_created",
                resource_id=created.id,
            )
            return InvestmentValuationRead.model_validate(created)

    async def portfolio(self, *, user: User) -> PortfolioSummaryRead:
        investment_transactions = await self.repository.list_transactions(user_id=user.id)
        holdings: dict[tuple[uuid.UUID, uuid.UUID], HoldingAccumulator] = {}
        currency = "INR"
        for transaction in reversed(investment_transactions):
            currency = transaction.currency
            key = (transaction.investment_account_id, transaction.asset_id)
            holding = holdings.setdefault(
                key,
                HoldingAccumulator(
                    investment_account=transaction.investment_account,
                    asset=transaction.asset,
                ),
            )
            if transaction.transaction_type == InvestmentTransactionType.CONTRIBUTION:
                holding.units += transaction.units
                holding.total_contributed += transaction.amount
            else:
                holding.units -= transaction.units
                holding.total_redeemed += transaction.amount
            if transaction.price_per_unit is not None:
                holding.latest_price = transaction.price_per_unit

        holding_reads: list[PortfolioHoldingRead] = []
        total_contributed = ZERO
        total_redeemed = ZERO
        current_value = ZERO
        for holding in holdings.values():
            if holding.units <= ZERO:
                continue
            valuation = await self.repository.latest_valuation(
                investment_account_id=holding.investment_account.id,
                asset_id=holding.asset.id,
            )
            value = valuation.market_value if valuation else ZERO
            if valuation is None and holding.latest_price is not None:
                value = holding.units * holding.latest_price
            net_invested = holding.total_contributed - holding.total_redeemed
            profit_loss = value - net_invested
            total_contributed += holding.total_contributed
            total_redeemed += holding.total_redeemed
            current_value += value
            holding_reads.append(
                PortfolioHoldingRead(
                    investment_account=InvestmentAccountRead.model_validate(
                        holding.investment_account
                    ),
                    asset=InvestmentAssetRead.model_validate(holding.asset),
                    units=holding.units,
                    total_contributed=holding.total_contributed,
                    total_redeemed=holding.total_redeemed,
                    net_invested=net_invested,
                    current_value=value,
                    profit_loss=profit_loss,
                    latest_valuation=(
                        InvestmentValuationRead.model_validate(valuation) if valuation else None
                    ),
                )
            )
        total_invested = total_contributed - total_redeemed
        return PortfolioSummaryRead(
            currency=currency,
            total_contributed=total_contributed,
            total_redeemed=total_redeemed,
            total_invested=total_invested,
            current_value=current_value,
            profit_loss=current_value - total_invested,
            holdings=holding_reads,
        )

    async def create_sip(self, *, user: User, payload: SipCreate) -> SipRead:
        async with self.transaction():
            investment_account = await self._get_investment_account(
                user=user, investment_account_id=payload.investment_account_id
            )
            asset = await self._get_asset(user=user, asset_id=payload.asset_id)
            source_account = await self._get_postable_account(
                user=user, account_id=payload.source_account_id
            )
            self._validate_currency(payload.currency, investment_account, asset, source_account)
            sip = SipPlan(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                name=payload.name.strip(),
                investment_account_id=investment_account.id,
                asset_id=asset.id,
                source_account_id=source_account.id,
                amount=payload.amount,
                currency=payload.currency,
                frequency=payload.frequency,
                start_date=payload.start_date,
                next_due_date=payload.next_due_date,
                end_date=payload.end_date,
                notes=payload.notes,
            )
            created = await self.repository.create_sip(sip)
            await self._audit(user_id=user.id, action="sips.created", resource_id=created.id)
            return SipRead.model_validate(created)

    async def list_sips(self, *, user: User) -> list[SipRead]:
        sips = await self.repository.list_sips(user_id=user.id)
        return [SipRead.model_validate(sip) for sip in sips]

    async def update_sip(
        self,
        *,
        user: User,
        sip_id: uuid.UUID,
        payload: SipUpdate,
    ) -> SipRead:
        async with self.transaction():
            sip = await self._get_sip(user=user, sip_id=sip_id)
            for field, value in payload.model_dump(exclude_unset=True).items():
                setattr(sip, field, value.strip() if isinstance(value, str) else value)
            sip.updated_by = user.id
            await self._audit(user_id=user.id, action="sips.updated", resource_id=sip.id)
            await self.db.flush()
            return SipRead.model_validate(await self.repository.reload_sip(sip.id))

    async def add_sip_installment(
        self,
        *,
        user: User,
        sip_id: uuid.UUID,
        payload: SipInstallmentCreate,
    ) -> SipRead:
        async with self.transaction():
            sip = await self._get_sip(user=user, sip_id=sip_id)
            existing = await self.repository.get_sip_installment(
                sip_plan_id=sip.id,
                due_date=payload.due_date,
            )
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="SIP installment already exists for this due date",
                )
            amount = payload.amount or sip.amount
            investment_transaction_id: uuid.UUID | None = None
            if payload.status == SipInstallmentStatus.PAID:
                if payload.paid_on is None or payload.units is None:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Paid SIP installment requires paid_on and units",
                    )
                investment_transaction = await self._create_contribution_without_commit(
                    user=user,
                    investment_account=sip.investment_account,
                    asset=sip.asset,
                    source_account=sip.source_account,
                    amount=amount,
                    units=payload.units,
                    price_per_unit=payload.price_per_unit,
                    currency=sip.currency,
                    transaction_date=payload.paid_on,
                    notes=payload.notes,
                )
                investment_transaction_id = investment_transaction.id
            installment = SipInstallment(
                user_id=user.id,
                created_by=user.id,
                updated_by=user.id,
                sip_plan_id=sip.id,
                investment_transaction_id=investment_transaction_id,
                due_date=payload.due_date,
                paid_on=payload.paid_on,
                amount=amount,
                units=payload.units,
                price_per_unit=payload.price_per_unit,
                status=payload.status,
                notes=payload.notes,
            )
            await self.repository.create_sip_installment(installment)
            sip.installments.append(installment)
            if payload.due_date >= sip.next_due_date:
                sip.next_due_date = next_sip_due_date(sip.next_due_date, sip.frequency)
            await self._audit(
                user_id=user.id,
                action="sips.installment_created",
                resource_id=sip.id,
            )
            await self.db.flush()
            return SipRead.model_validate(await self.repository.reload_sip(sip.id))

    async def _create_contribution_without_commit(
        self,
        *,
        user: User,
        investment_account: InvestmentAccount,
        asset: InvestmentAsset,
        source_account: Account,
        amount: Decimal,
        units: Decimal,
        price_per_unit: Decimal | None,
        currency: str,
        transaction_date: date,
        notes: str | None,
    ) -> InvestmentTransaction:
        ledger_transaction = await self._post_cash_transfer(
            user=user,
            source_account=source_account,
            destination_account=investment_account.account,
            amount=amount,
            currency=currency,
            description=f"SIP contribution: {asset.name}",
            transaction_date=transaction_date,
            notes=notes,
            audit_action="sips.contribution_posted",
        )
        investment_transaction = InvestmentTransaction(
            user_id=user.id,
            created_by=user.id,
            updated_by=user.id,
            investment_account_id=investment_account.id,
            asset_id=asset.id,
            cash_account_id=source_account.id,
            ledger_transaction_id=ledger_transaction.id,
            transaction_type=InvestmentTransactionType.CONTRIBUTION,
            transaction_date=transaction_date,
            amount=amount,
            units=units,
            price_per_unit=price_per_unit,
            fees=ZERO,
            currency=currency,
            notes=notes,
        )
        return await self.repository.create_transaction(investment_transaction)

    async def _get_investment_account(
        self, *, user: User, investment_account_id: uuid.UUID
    ) -> InvestmentAccount:
        investment_account = await self.repository.get_investment_account(investment_account_id)
        if (
            investment_account is None
            or investment_account.user_id != user.id
            or not investment_account.is_active
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Investment account not found",
            )
        if investment_account.account.status == AccountStatus.ARCHIVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Investment ledger account is archived",
            )
        return investment_account

    async def _get_asset(
        self, *, user: User, asset_id: uuid.UUID, active_required: bool = True
    ) -> InvestmentAsset:
        asset = await self.repository.get_asset(asset_id)
        if asset is None or asset.user_id != user.id or (active_required and not asset.is_active):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Investment asset not found",
            )
        return asset

    async def _get_sip(self, *, user: User, sip_id: uuid.UUID) -> SipPlan:
        sip = await self.repository.get_sip(sip_id)
        if sip is None or sip.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SIP not found")
        return sip

    async def _get_postable_account(self, *, user: User, account_id: uuid.UUID) -> Account:
        account = await self.ledger_repository.get_account(account_id)
        if account is None or account.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Account not found")
        if account.status == AccountStatus.ARCHIVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Account is archived",
            )
        return account

    def _validate_currency(
        self,
        currency: str,
        investment_account: InvestmentAccount,
        asset: InvestmentAsset,
        cash_account: Account,
    ) -> None:
        if (
            investment_account.currency != currency
            or investment_account.account.currency != currency
            or asset.currency != currency
            or cash_account.currency != currency
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Investment, asset, and cash account currencies must match",
            )

    async def _ensure_redeemable_units(
        self,
        *,
        user: User,
        investment_account_id: uuid.UUID,
        asset_id: uuid.UUID,
        units: Decimal,
    ) -> None:
        portfolio = await self.portfolio(user=user)
        for holding in portfolio.holdings:
            if (
                holding.investment_account.id == investment_account_id
                and holding.asset.id == asset_id
                and holding.units >= units
            ):
                return
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Redemption units exceed current holding",
        )

    async def _post_cash_transfer(
        self,
        *,
        user: User,
        source_account: Account,
        destination_account: Account,
        amount: Decimal,
        currency: str,
        description: str,
        transaction_date: date,
        notes: str | None,
        audit_action: str,
    ) -> Transaction:
        entries = [
            _Entry(destination_account.id, EntrySide.DEBIT, amount, currency),
            _Entry(source_account.id, EntrySide.CREDIT, amount, currency),
        ]
        accounts = {source_account.id: source_account, destination_account.id: destination_account}
        validate_balanced_entries(entries, accounts)
        transaction = Transaction(
            user_id=user.id,
            created_by=user.id,
            updated_by=user.id,
            transaction_date=transaction_date,
            description=description,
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
                account=account,
                source="investment",
            )
        await self.ledger_repository.create_transaction(transaction)
        await self._audit(user_id=user.id, action=audit_action, resource_id=transaction.id)
        await self.db.flush()
        reloaded = await self.ledger_repository.get_transaction(transaction.id)
        if reloaded is None:
            raise HTTPException(status_code=500, detail="Investment transaction reload failed")
        return reloaded

    async def _audit(
        self,
        *,
        user_id: uuid.UUID,
        action: str,
        resource_id: uuid.UUID,
    ) -> AuditLog:
        return await self.auth_repository.create_audit_log(
            action=action,
            resource_type="investment",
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


def next_sip_due_date(due_date: date, frequency: object) -> date:
    if frequency == SipFrequency.WEEKLY:
        return due_date + timedelta(days=7)
    if frequency == SipFrequency.QUARTERLY:
        return add_months(due_date, 3)
    if frequency == SipFrequency.YEARLY:
        return add_months(due_date, 12)
    return add_months(due_date, 1)


def add_months(value: date, months: int) -> date:
    import calendar

    month = value.month - 1 + months
    year = value.year + month // 12
    month = month % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return value.replace(year=year, month=month, day=day)
