import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db
from app.recurring.schemas import (
    GeneratedOccurrenceRead,
    RecurringTransactionCreate,
    RecurringTransactionRead,
    RecurringTransactionUpdate,
)
from app.recurring.service import RecurringService

router = APIRouter()


@router.post("", response_model=ApiResponse[RecurringTransactionRead])
async def create_recurring_transaction(
    payload: RecurringTransactionCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[RecurringTransactionRead]:
    recurring = await RecurringService(db).create_recurring_transaction(user=user, payload=payload)
    return ok(recurring)


@router.get("", response_model=ApiResponse[list[RecurringTransactionRead]])
async def list_recurring_transactions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[RecurringTransactionRead]]:
    recurring = await RecurringService(db).list_recurring_transactions(user=user)
    return ok(recurring)


@router.post("/generate-due", response_model=ApiResponse[list[GeneratedOccurrenceRead]])
async def generate_due_occurrences(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[GeneratedOccurrenceRead]]:
    generated = await RecurringService(db).generate_due_occurrences(user=user)
    return ok(generated)


@router.get("/{recurring_id}", response_model=ApiResponse[RecurringTransactionRead])
async def get_recurring_transaction(
    recurring_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[RecurringTransactionRead]:
    recurring = await RecurringService(db).get_recurring_transaction(
        user=user,
        recurring_id=recurring_id,
    )
    return ok(recurring)


@router.patch("/{recurring_id}", response_model=ApiResponse[RecurringTransactionRead])
async def update_recurring_transaction(
    recurring_id: uuid.UUID,
    payload: RecurringTransactionUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[RecurringTransactionRead]:
    recurring = await RecurringService(db).update_recurring_transaction(
        user=user,
        recurring_id=recurring_id,
        payload=payload,
    )
    return ok(recurring)


@router.post("/{recurring_id}/pause", response_model=ApiResponse[RecurringTransactionRead])
async def pause_recurring_transaction(
    recurring_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[RecurringTransactionRead]:
    recurring = await RecurringService(db).pause_recurring_transaction(
        user=user,
        recurring_id=recurring_id,
    )
    return ok(recurring)


@router.post("/{recurring_id}/resume", response_model=ApiResponse[RecurringTransactionRead])
async def resume_recurring_transaction(
    recurring_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[RecurringTransactionRead]:
    recurring = await RecurringService(db).resume_recurring_transaction(
        user=user,
        recurring_id=recurring_id,
    )
    return ok(recurring)


@router.post("/{recurring_id}/skip", response_model=ApiResponse[RecurringTransactionRead])
async def skip_next_occurrence(
    recurring_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[RecurringTransactionRead]:
    recurring = await RecurringService(db).skip_next_occurrence(
        user=user,
        recurring_id=recurring_id,
    )
    return ok(recurring)
