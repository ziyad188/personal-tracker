import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.people.schemas import (
    ReceivableCreate,
    ReceivableDetail,
    ReceivableExtend,
    ReceivableRead,
    ReceivableRepaymentCreate,
    ReceivableWriteOffCreate,
)
from app.people.service import PeopleService

router = APIRouter()


@router.post("", response_model=ApiResponse[ReceivableRead])
async def create_receivable(
    payload: ReceivableCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ReceivableRead]:
    receivable = await PeopleService(db).create_receivable(user=user, payload=payload)
    return ok(receivable)


@router.get("", response_model=ApiResponse[list[ReceivableRead]])
async def list_receivables(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[ReceivableRead]]:
    receivables = await PeopleService(db).list_receivables(user=user)
    return ok(receivables)


@router.get("/{receivable_id}", response_model=ApiResponse[ReceivableDetail])
async def get_receivable(
    receivable_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ReceivableDetail]:
    receivable = await PeopleService(db).get_receivable_detail(
        user=user,
        receivable_id=receivable_id,
    )
    return ok(receivable)


@router.post("/{receivable_id}/repayments", response_model=ApiResponse[ReceivableRead])
async def create_receivable_repayment(
    receivable_id: uuid.UUID,
    payload: ReceivableRepaymentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ReceivableRead]:
    receivable = await PeopleService(db).create_receivable_repayment(
        user=user,
        receivable_id=receivable_id,
        payload=payload,
    )
    return ok(receivable)


@router.post("/{receivable_id}/extend", response_model=ApiResponse[ReceivableRead])
async def extend_receivable(
    receivable_id: uuid.UUID,
    payload: ReceivableExtend,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ReceivableRead]:
    receivable = await PeopleService(db).extend_receivable(
        user=user,
        receivable_id=receivable_id,
        payload=payload,
    )
    return ok(receivable)


@router.post("/{receivable_id}/write-off", response_model=ApiResponse[ReceivableRead])
async def write_off_receivable(
    receivable_id: uuid.UUID,
    payload: ReceivableWriteOffCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[ReceivableRead]:
    receivable = await PeopleService(db).write_off_receivable(
        user=user,
        receivable_id=receivable_id,
        payload=payload,
    )
    return ok(receivable)
