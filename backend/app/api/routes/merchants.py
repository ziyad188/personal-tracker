import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.transactions.schemas import MerchantCreate, MerchantRead, MerchantUpdate
from app.transactions.service import TransactionWorkflowService

router = APIRouter()


@router.post("", response_model=ApiResponse[MerchantRead])
async def create_merchant(
    payload: MerchantCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MerchantRead]:
    merchant = await TransactionWorkflowService(db).create_merchant(user=user, payload=payload)
    return ok(MerchantRead.model_validate(merchant))


@router.get("", response_model=ApiResponse[list[MerchantRead]])
async def list_merchants(
    include_inactive: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[MerchantRead]]:
    merchants = await TransactionWorkflowService(db).list_merchants(
        user=user,
        include_inactive=include_inactive,
    )
    return ok([MerchantRead.model_validate(merchant) for merchant in merchants])


@router.get("/{merchant_id}", response_model=ApiResponse[MerchantRead])
async def get_merchant(
    merchant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MerchantRead]:
    merchant = await TransactionWorkflowService(db).get_merchant(user=user, merchant_id=merchant_id)
    return ok(MerchantRead.model_validate(merchant))


@router.patch("/{merchant_id}", response_model=ApiResponse[MerchantRead])
async def update_merchant(
    merchant_id: uuid.UUID,
    payload: MerchantUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MerchantRead]:
    merchant = await TransactionWorkflowService(db).update_merchant(
        user=user,
        merchant_id=merchant_id,
        payload=payload,
    )
    return ok(MerchantRead.model_validate(merchant))


@router.delete("/{merchant_id}", response_model=ApiResponse[MerchantRead])
async def deactivate_merchant(
    merchant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MerchantRead]:
    merchant = await TransactionWorkflowService(db).deactivate_merchant(
        user=user,
        merchant_id=merchant_id,
    )
    return ok(MerchantRead.model_validate(merchant))
