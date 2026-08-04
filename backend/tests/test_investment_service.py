from collections.abc import AsyncIterator
from datetime import date
from decimal import Decimal

import pytest
from app.accounts.models import AccountType
from app.accounts.schemas import AccountCreate
from app.accounts.service import AccountService
from app.auth.security import hash_password
from app.auth.service import AuthService
from app.db.base import Base
from app.investments.models import (
    InvestmentAssetType,
    SipFrequency,
    SipInstallmentStatus,
)
from app.investments.schemas import (
    InvestmentAccountCreate,
    InvestmentAssetCreate,
    InvestmentContributionCreate,
    InvestmentRedemptionCreate,
    InvestmentValuationCreate,
    SipCreate,
    SipInstallmentCreate,
)
from app.investments.service import InvestmentService
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine


@pytest.fixture
async def session() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as db:
        yield db

    await engine.dispose()


async def create_owner(session: AsyncSession, email: str = "owner@example.com"):
    service = AuthService(session)
    async with service.transaction():
        user = await service.repository.create_user(
            email=email,
            full_name="Owner",
            password_hash=hash_password("correct-password"),
        )
        await service.repository.create_user_settings(user_id=user.id)
    return user


async def create_bank_account(session: AsyncSession, user):
    return await AccountService(session).create_account(
        user=user,
        payload=AccountCreate(
            name="Salary Bank",
            account_type=AccountType.BANK,
            currency="INR",
            current_balance=Decimal("1000.00"),
            available_balance=Decimal("1000.00"),
        ),
    )


@pytest.mark.asyncio
async def test_contribution_valuation_and_redemption_update_portfolio_and_balances(
    session: AsyncSession,
) -> None:
    user = await create_owner(session)
    bank = await create_bank_account(session, user)
    service = InvestmentService(session)
    investment_account = await service.create_investment_account(
        user=user,
        payload=InvestmentAccountCreate(name="Broker Portfolio", provider="Broker", currency="INR"),
    )
    asset = await service.create_asset(
        user=user,
        payload=InvestmentAssetCreate(
            name="Index Fund",
            asset_type=InvestmentAssetType.MUTUAL_FUND,
            symbol="IDX",
            currency="INR",
        ),
    )

    contribution = await service.create_contribution(
        user=user,
        payload=InvestmentContributionCreate(
            investment_account_id=investment_account.id,
            asset_id=asset.id,
            source_account_id=bank.id,
            amount=Decimal("300.00"),
            units=Decimal("10.000000"),
            price_per_unit=Decimal("30.000000"),
            currency="INR",
            transaction_date=date(2026, 8, 4),
        ),
    )
    assert contribution.transaction_type.name == "CONTRIBUTION"

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    fresh_investment_account = await AccountService(session).get_account(
        user=user,
        account_id=investment_account.account_id,
    )
    assert fresh_bank.current_balance == Decimal("700.00")
    assert fresh_investment_account.current_balance == Decimal("300.00")

    valuation = await service.create_valuation(
        user=user,
        payload=InvestmentValuationCreate(
            investment_account_id=investment_account.id,
            asset_id=asset.id,
            valuation_date=date(2026, 8, 5),
            market_value=Decimal("350.00"),
        ),
    )
    assert valuation.market_value == Decimal("350.00")

    portfolio = await service.portfolio(user=user)
    assert portfolio.total_invested == Decimal("300.00")
    assert portfolio.current_value == Decimal("350.00")
    assert portfolio.profit_loss == Decimal("50.00")
    assert portfolio.holdings[0].units == Decimal("10.000000")

    redemption = await service.create_redemption(
        user=user,
        payload=InvestmentRedemptionCreate(
            investment_account_id=investment_account.id,
            asset_id=asset.id,
            destination_account_id=bank.id,
            amount=Decimal("60.00"),
            units=Decimal("2.000000"),
            price_per_unit=Decimal("30.000000"),
            currency="INR",
            transaction_date=date(2026, 8, 6),
        ),
    )
    assert redemption.transaction_type.name == "REDEMPTION"

    fresh_bank = await AccountService(session).get_account(user=user, account_id=bank.id)
    assert fresh_bank.current_balance == Decimal("760.00")

    with pytest.raises(HTTPException):
        await service.create_redemption(
            user=user,
            payload=InvestmentRedemptionCreate(
                investment_account_id=investment_account.id,
                asset_id=asset.id,
                destination_account_id=bank.id,
                amount=Decimal("500.00"),
                units=Decimal("99.000000"),
                currency="INR",
                transaction_date=date(2026, 8, 7),
            ),
        )


@pytest.mark.asyncio
async def test_paid_sip_installment_creates_contribution_history(session: AsyncSession) -> None:
    user = await create_owner(session)
    bank = await create_bank_account(session, user)
    service = InvestmentService(session)
    investment_account = await service.create_investment_account(
        user=user,
        payload=InvestmentAccountCreate(name="MF Folio", currency="INR"),
    )
    asset = await service.create_asset(
        user=user,
        payload=InvestmentAssetCreate(
            name="Growth Fund",
            asset_type=InvestmentAssetType.MUTUAL_FUND,
            currency="INR",
        ),
    )
    sip = await service.create_sip(
        user=user,
        payload=SipCreate(
            name="Monthly SIP",
            investment_account_id=investment_account.id,
            asset_id=asset.id,
            source_account_id=bank.id,
            amount=Decimal("100.00"),
            currency="INR",
            frequency=SipFrequency.MONTHLY,
            start_date=date(2026, 8, 1),
            next_due_date=date(2026, 8, 10),
        ),
    )

    updated = await service.add_sip_installment(
        user=user,
        sip_id=sip.id,
        payload=SipInstallmentCreate(
            due_date=date(2026, 8, 10),
            paid_on=date(2026, 8, 10),
            units=Decimal("4.000000"),
            price_per_unit=Decimal("25.000000"),
            status=SipInstallmentStatus.PAID,
        ),
    )

    assert len(updated.installments) == 1
    assert updated.installments[0].investment_transaction_id is not None
    assert updated.next_due_date == date(2026, 9, 10)
    portfolio = await service.portfolio(user=user)
    assert portfolio.total_contributed == Decimal("100.00")
    assert portfolio.holdings[0].asset.id == asset.id
