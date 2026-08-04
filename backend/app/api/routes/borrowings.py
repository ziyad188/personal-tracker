import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.people.schemas import (
    BorrowingCreate,
    BorrowingDetail,
    BorrowingRead,
    BorrowingRepaymentCreate,
)
from app.people.service import PeopleService

router = APIRouter()


@router.post("", response_model=ApiResponse[BorrowingRead])
async def create_borrowing(
    payload: BorrowingCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[BorrowingRead]:
    borrowing = await PeopleService(db).create_borrowing(user=user, payload=payload)
    return ok(borrowing)


@router.get("", response_model=ApiResponse[list[BorrowingRead]])
async def list_borrowings(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[BorrowingRead]]:
    borrowings = await PeopleService(db).list_borrowings(user=user)
    return ok(borrowings)


@router.get("/{borrowing_id}", response_model=ApiResponse[BorrowingDetail])
async def get_borrowing(
    borrowing_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[BorrowingDetail]:
    borrowing = await PeopleService(db).get_borrowing_detail(
        user=user,
        borrowing_id=borrowing_id,
    )
    return ok(borrowing)


@router.post("/{borrowing_id}/repayments", response_model=ApiResponse[BorrowingRead])
async def create_borrowing_repayment(
    borrowing_id: uuid.UUID,
    payload: BorrowingRepaymentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[BorrowingRead]:
    borrowing = await PeopleService(db).create_borrowing_repayment(
        user=user,
        borrowing_id=borrowing_id,
        payload=payload,
    )
    return ok(borrowing)
