from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import (
    get_current_session,
    get_current_user,
    request_context_from_request,
)
from app.auth.models import User, UserSession
from app.auth.schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    LoginResponse,
    LogoutRequest,
    RefreshRequest,
    ResetPasswordRequest,
    TokenPair,
    UserRead,
)
from app.auth.service import AuthService, RequestContext
from app.core.responses import ApiResponse, ok
from app.db.session import get_db

router = APIRouter()


def build_request_context(request: Request) -> RequestContext:
    ip_address, user_agent = request_context_from_request(request)
    return RequestContext(ip_address=ip_address, user_agent=user_agent)


@router.post("/login", response_model=ApiResponse[LoginResponse])
async def login(
    payload: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> ApiResponse[LoginResponse]:
    result = await AuthService(db).login(
        email=payload.email,
        password=payload.password,
        context=build_request_context(request),
    )
    return ok(LoginResponse(user=UserRead.model_validate(result.user), tokens=result.tokens))


@router.post("/logout", response_model=ApiResponse[dict[str, str]])
async def logout(
    _: LogoutRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
    session: UserSession = Depends(get_current_session),
) -> ApiResponse[dict[str, str]]:
    await AuthService(db).logout(
        current_session=session,
        user=user,
        context=build_request_context(request),
    )
    return ok({"status": "ok"})


@router.post("/refresh", response_model=ApiResponse[TokenPair])
async def refresh(
    payload: RefreshRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> ApiResponse[TokenPair]:
    tokens = await AuthService(db).refresh(
        refresh_token=payload.refresh_token,
        context=build_request_context(request),
    )
    return ok(tokens)


@router.post("/forgot-password", response_model=ApiResponse[ForgotPasswordResponse])
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> ApiResponse[ForgotPasswordResponse]:
    reset_token = await AuthService(db).request_password_reset(
        email=payload.email,
        context=build_request_context(request),
    )
    return ok(ForgotPasswordResponse(reset_token=reset_token))


@router.post("/reset-password", response_model=ApiResponse[dict[str, str]])
async def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> ApiResponse[dict[str, str]]:
    await AuthService(db).reset_password(
        token=payload.token,
        new_password=payload.new_password,
        context=build_request_context(request),
    )
    return ok({"status": "ok"})


@router.post("/change-password", response_model=ApiResponse[dict[str, str]])
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[dict[str, str]]:
    await AuthService(db).change_password(
        user=user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        context=build_request_context(request),
    )
    return ok({"status": "ok"})


@router.get("/me", response_model=ApiResponse[UserRead])
async def me(user: User = Depends(get_current_user)) -> ApiResponse[UserRead]:
    return ok(UserRead.model_validate(user))
