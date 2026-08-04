import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.recurring.schemas import SubscriptionCreate, SubscriptionRead, SubscriptionUpdate
from app.recurring.service import RecurringService

router = APIRouter()


@router.post("", response_model=ApiResponse[SubscriptionRead])
async def create_subscription(
    payload: SubscriptionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SubscriptionRead]:
    subscription = await RecurringService(db).create_subscription(user=user, payload=payload)
    return ok(subscription)


@router.get("", response_model=ApiResponse[list[SubscriptionRead]])
async def list_subscriptions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[SubscriptionRead]]:
    subscriptions = await RecurringService(db).list_subscriptions(user=user)
    return ok(subscriptions)


@router.get("/{subscription_id}", response_model=ApiResponse[SubscriptionRead])
async def get_subscription(
    subscription_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SubscriptionRead]:
    subscription = await RecurringService(db).get_subscription(
        user=user,
        subscription_id=subscription_id,
    )
    return ok(subscription)


@router.patch("/{subscription_id}", response_model=ApiResponse[SubscriptionRead])
async def update_subscription(
    subscription_id: uuid.UUID,
    payload: SubscriptionUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SubscriptionRead]:
    subscription = await RecurringService(db).update_subscription(
        user=user,
        subscription_id=subscription_id,
        payload=payload,
    )
    return ok(subscription)


@router.delete("/{subscription_id}", response_model=ApiResponse[SubscriptionRead])
async def cancel_subscription(
    subscription_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SubscriptionRead]:
    subscription = await RecurringService(db).cancel_subscription(
        user=user,
        subscription_id=subscription_id,
    )
    return ok(subscription)
