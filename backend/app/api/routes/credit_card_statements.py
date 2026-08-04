import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.credit_cards.schemas import (
    CreditCardStatementDetail,
    CreditCardStatementPaymentCreate,
)
from app.credit_cards.service import CreditCardService
from app.db.session import get_db

router = APIRouter()


@router.get("/{statement_id}", response_model=ApiResponse[CreditCardStatementDetail])
async def get_statement(
    statement_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardStatementDetail]:
    statement = await CreditCardService(db).get_statement_detail(
        user=user,
        statement_id=statement_id,
    )
    return ok(statement)


@router.post("/{statement_id}/generate", response_model=ApiResponse[CreditCardStatementDetail])
async def generate_statement(
    statement_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardStatementDetail]:
    statement = await CreditCardService(db).generate_statement(
        user=user,
        statement_id=statement_id,
    )
    return ok(statement)


@router.post("/{statement_id}/reconcile", response_model=ApiResponse[CreditCardStatementDetail])
async def reconcile_statement(
    statement_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardStatementDetail]:
    statement = await CreditCardService(db).reconcile_statement(
        user=user,
        statement_id=statement_id,
    )
    return ok(statement)


@router.post("/{statement_id}/payment", response_model=ApiResponse[CreditCardStatementDetail])
async def pay_statement(
    statement_id: uuid.UUID,
    payload: CreditCardStatementPaymentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardStatementDetail]:
    statement = await CreditCardService(db).pay_statement(
        user=user,
        statement_id=statement_id,
        payload=payload,
    )
    return ok(statement)
