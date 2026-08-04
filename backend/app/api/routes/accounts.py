import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounts.models import AccountType
from app.accounts.schemas import (
    AccountBalanceRead,
    AccountCreate,
    AccountListResponse,
    AccountRead,
    AccountSummaryRead,
    AccountUpdate,
)
from app.accounts.service import AccountService
from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.core.responses import ApiResponse, ok
from app.db.session import get_db

router = APIRouter()


@router.post("", response_model=ApiResponse[AccountRead])
async def create_account(
    payload: AccountCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[AccountRead]:
    account = await AccountService(db).create_account(user=user, payload=payload)
    return ok(AccountRead.model_validate(account))


@router.get("", response_model=ApiResponse[AccountListResponse])
async def list_accounts(
    include_archived: bool = Query(default=False),
    account_type: AccountType | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[AccountListResponse]:
    accounts, summary = await AccountService(db).list_accounts(
        user=user,
        include_archived=include_archived,
        account_type=account_type,
    )
    return ok(
        AccountListResponse(
            accounts=[AccountRead.model_validate(account) for account in accounts],
            summary=summary,
        )
    )


@router.get("/{account_id}", response_model=ApiResponse[AccountRead])
async def get_account(
    account_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[AccountRead]:
    account = await AccountService(db).get_account(user=user, account_id=account_id)
    return ok(AccountRead.model_validate(account))


@router.patch("/{account_id}", response_model=ApiResponse[AccountRead])
async def update_account(
    account_id: uuid.UUID,
    payload: AccountUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[AccountRead]:
    account = await AccountService(db).update_account(
        user=user,
        account_id=account_id,
        payload=payload,
    )
    return ok(AccountRead.model_validate(account))


@router.post("/{account_id}/archive", response_model=ApiResponse[AccountRead])
async def archive_account(
    account_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[AccountRead]:
    account = await AccountService(db).archive_account(user=user, account_id=account_id)
    return ok(AccountRead.model_validate(account))


@router.get("/{account_id}/balance", response_model=ApiResponse[AccountBalanceRead])
async def get_account_balance(
    account_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[AccountBalanceRead]:
    balance = await AccountService(db).get_balance(user=user, account_id=account_id)
    return ok(balance)


@router.get("/{account_id}/summary", response_model=ApiResponse[AccountSummaryRead])
async def get_account_summary(
    account_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[AccountSummaryRead]:
    summary = await AccountService(db).get_summary(user=user, account_id=account_id)
    return ok(summary)
