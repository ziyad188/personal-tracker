import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.credit_cards.schemas import (
    CreditCardCreate,
    CreditCardPaymentCreate,
    CreditCardPurchaseCreate,
    CreditCardRead,
    CreditCardRefundCreate,
    CreditCardStatementCreate,
    CreditCardStatementRead,
    CreditCardSummary,
    CreditCardTransactionList,
    CreditCardUpdate,
)
from app.credit_cards.service import CreditCardService
from app.db.session import get_db
from app.transactions.schemas import MoneyTransactionRead

router = APIRouter()


@router.post("", response_model=ApiResponse[CreditCardRead])
async def create_credit_card(
    payload: CreditCardCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardRead]:
    card = await CreditCardService(db).create_card(user=user, payload=payload)
    return ok(CreditCardRead.model_validate(card))


@router.get("", response_model=ApiResponse[list[CreditCardRead]])
async def list_credit_cards(
    include_inactive: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[CreditCardRead]]:
    cards = await CreditCardService(db).list_cards(user=user, include_inactive=include_inactive)
    return ok([CreditCardRead.model_validate(card) for card in cards])


@router.get("/{card_id}", response_model=ApiResponse[CreditCardRead])
async def get_credit_card(
    card_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardRead]:
    card = await CreditCardService(db).get_card(user=user, card_id=card_id)
    return ok(CreditCardRead.model_validate(card))


@router.patch("/{card_id}", response_model=ApiResponse[CreditCardRead])
async def update_credit_card(
    card_id: uuid.UUID,
    payload: CreditCardUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardRead]:
    card = await CreditCardService(db).update_card(user=user, card_id=card_id, payload=payload)
    return ok(CreditCardRead.model_validate(card))


@router.post("/{card_id}/purchase", response_model=ApiResponse[MoneyTransactionRead])
async def create_purchase(
    card_id: uuid.UUID,
    payload: CreditCardPurchaseCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MoneyTransactionRead]:
    transaction = await CreditCardService(db).create_purchase(
        user=user, card_id=card_id, payload=payload
    )
    return ok(transaction)


@router.post("/{card_id}/refund", response_model=ApiResponse[MoneyTransactionRead])
async def create_refund(
    card_id: uuid.UUID,
    payload: CreditCardRefundCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MoneyTransactionRead]:
    transaction = await CreditCardService(db).create_refund(
        user=user, card_id=card_id, payload=payload
    )
    return ok(transaction)


@router.post("/{card_id}/payment", response_model=ApiResponse[MoneyTransactionRead])
async def create_payment(
    card_id: uuid.UUID,
    payload: CreditCardPaymentCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[MoneyTransactionRead]:
    transaction = await CreditCardService(db).create_payment(
        user=user, card_id=card_id, payload=payload
    )
    return ok(transaction)


@router.get("/{card_id}/summary", response_model=ApiResponse[CreditCardSummary])
async def get_summary(
    card_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardSummary]:
    summary = await CreditCardService(db).get_summary(user=user, card_id=card_id)
    return ok(summary)


@router.get("/{card_id}/transactions", response_model=ApiResponse[CreditCardTransactionList])
async def list_card_transactions(
    card_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardTransactionList]:
    transactions = await CreditCardService(db).list_transactions(user=user, card_id=card_id)
    return ok(transactions)


@router.post("/{card_id}/statements", response_model=ApiResponse[CreditCardStatementRead])
async def create_statement(
    card_id: uuid.UUID,
    payload: CreditCardStatementCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[CreditCardStatementRead]:
    statement = await CreditCardService(db).create_statement(
        user=user,
        card_id=card_id,
        payload=payload,
    )
    return ok(CreditCardStatementRead.model_validate(statement))


@router.get("/{card_id}/statements", response_model=ApiResponse[list[CreditCardStatementRead]])
async def list_statements(
    card_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[CreditCardStatementRead]]:
    statements = await CreditCardService(db).list_statements(user=user, card_id=card_id)
    return ok([CreditCardStatementRead.model_validate(statement) for statement in statements])
