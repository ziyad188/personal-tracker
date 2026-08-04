import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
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
    PortfolioSummaryRead,
    SipCreate,
    SipInstallmentCreate,
    SipRead,
    SipUpdate,
)
from app.investments.service import InvestmentService

router = APIRouter()
sips_router = APIRouter()


@router.post("/accounts", response_model=ApiResponse[InvestmentAccountRead])
async def create_investment_account(
    payload: InvestmentAccountCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[InvestmentAccountRead]:
    account = await InvestmentService(db).create_investment_account(user=user, payload=payload)
    return ok(account)


@router.get("/accounts", response_model=ApiResponse[list[InvestmentAccountRead]])
async def list_investment_accounts(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[InvestmentAccountRead]]:
    accounts = await InvestmentService(db).list_investment_accounts(user=user)
    return ok(accounts)


@router.post("/assets", response_model=ApiResponse[InvestmentAssetRead])
async def create_investment_asset(
    payload: InvestmentAssetCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[InvestmentAssetRead]:
    asset = await InvestmentService(db).create_asset(user=user, payload=payload)
    return ok(asset)


@router.get("/assets", response_model=ApiResponse[list[InvestmentAssetRead]])
async def list_investment_assets(
    include_inactive: bool = False,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[InvestmentAssetRead]]:
    assets = await InvestmentService(db).list_assets(
        user=user,
        include_inactive=include_inactive,
    )
    return ok(assets)


@router.patch("/assets/{asset_id}", response_model=ApiResponse[InvestmentAssetRead])
async def update_investment_asset(
    asset_id: uuid.UUID,
    payload: InvestmentAssetUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[InvestmentAssetRead]:
    asset = await InvestmentService(db).update_asset(
        user=user,
        asset_id=asset_id,
        payload=payload,
    )
    return ok(asset)


@router.delete("/assets/{asset_id}", response_model=ApiResponse[InvestmentAssetRead])
async def deactivate_investment_asset(
    asset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[InvestmentAssetRead]:
    asset = await InvestmentService(db).deactivate_asset(user=user, asset_id=asset_id)
    return ok(asset)


@router.post("/contributions", response_model=ApiResponse[InvestmentTransactionRead])
async def create_investment_contribution(
    payload: InvestmentContributionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[InvestmentTransactionRead]:
    transaction = await InvestmentService(db).create_contribution(user=user, payload=payload)
    return ok(transaction)


@router.post("/redemptions", response_model=ApiResponse[InvestmentTransactionRead])
async def create_investment_redemption(
    payload: InvestmentRedemptionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[InvestmentTransactionRead]:
    transaction = await InvestmentService(db).create_redemption(user=user, payload=payload)
    return ok(transaction)


@router.post("/valuations", response_model=ApiResponse[InvestmentValuationRead])
async def create_investment_valuation(
    payload: InvestmentValuationCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[InvestmentValuationRead]:
    valuation = await InvestmentService(db).create_valuation(user=user, payload=payload)
    return ok(valuation)


@router.get("/portfolio", response_model=ApiResponse[PortfolioSummaryRead])
async def get_investment_portfolio(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[PortfolioSummaryRead]:
    portfolio = await InvestmentService(db).portfolio(user=user)
    return ok(portfolio)


@sips_router.post("", response_model=ApiResponse[SipRead])
async def create_sip(
    payload: SipCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SipRead]:
    sip = await InvestmentService(db).create_sip(user=user, payload=payload)
    return ok(sip)


@sips_router.get("", response_model=ApiResponse[list[SipRead]])
async def list_sips(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[SipRead]]:
    sips = await InvestmentService(db).list_sips(user=user)
    return ok(sips)


@sips_router.patch("/{sip_id}", response_model=ApiResponse[SipRead])
async def update_sip(
    sip_id: uuid.UUID,
    payload: SipUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SipRead]:
    sip = await InvestmentService(db).update_sip(user=user, sip_id=sip_id, payload=payload)
    return ok(sip)


@sips_router.post("/{sip_id}/installments", response_model=ApiResponse[SipRead])
async def add_sip_installment(
    sip_id: uuid.UUID,
    payload: SipInstallmentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SipRead]:
    sip = await InvestmentService(db).add_sip_installment(
        user=user,
        sip_id=sip_id,
        payload=payload,
    )
    return ok(sip)
