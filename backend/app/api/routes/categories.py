import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.transactions.models import CategoryType
from app.transactions.schemas import CategoryCreate, CategoryRead, CategoryUpdate
from app.transactions.service import TransactionWorkflowService

router = APIRouter()


@router.post("", response_model=ApiResponse[CategoryRead])
async def create_category(
    payload: CategoryCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CategoryRead]:
    category = await TransactionWorkflowService(db).create_category(user=user, payload=payload)
    return ok(CategoryRead.model_validate(category))


@router.get("", response_model=ApiResponse[list[CategoryRead]])
async def list_categories(
    include_inactive: bool = Query(default=False),
    category_type: CategoryType | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[CategoryRead]]:
    categories = await TransactionWorkflowService(db).list_categories(
        user=user,
        include_inactive=include_inactive,
        category_type=category_type,
    )
    return ok([CategoryRead.model_validate(category) for category in categories])


@router.get("/{category_id}", response_model=ApiResponse[CategoryRead])
async def get_category(
    category_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CategoryRead]:
    category = await TransactionWorkflowService(db).get_category(user=user, category_id=category_id)
    return ok(CategoryRead.model_validate(category))


@router.patch("/{category_id}", response_model=ApiResponse[CategoryRead])
async def update_category(
    category_id: uuid.UUID,
    payload: CategoryUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CategoryRead]:
    category = await TransactionWorkflowService(db).update_category(
        user=user,
        category_id=category_id,
        payload=payload,
    )
    return ok(CategoryRead.model_validate(category))


@router.delete("/{category_id}", response_model=ApiResponse[CategoryRead])
async def deactivate_category(
    category_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CategoryRead]:
    category = await TransactionWorkflowService(db).deactivate_category(
        user=user,
        category_id=category_id,
    )
    return ok(CategoryRead.model_validate(category))
