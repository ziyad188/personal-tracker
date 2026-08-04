import uuid

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user, request_context_from_request
from app.auth.models import User
from app.auth.schemas import SessionRead
from app.auth.service import AuthService, RequestContext
from app.core.responses import ApiResponse, ok
from app.db.session import get_db

router = APIRouter()


def build_request_context(request: Request) -> RequestContext:
    ip_address, user_agent = request_context_from_request(request)
    return RequestContext(ip_address=ip_address, user_agent=user_agent)


@router.get("", response_model=ApiResponse[list[SessionRead]])
async def list_sessions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[list[SessionRead]]:
    user_sessions = await AuthService(db).list_sessions(user.id)
    return ok([SessionRead.model_validate(user_session) for user_session in user_sessions])


@router.delete(
    "/{session_id}",
    response_model=ApiResponse[dict[str, str]],
    status_code=status.HTTP_200_OK,
)
async def revoke_session(
    session_id: uuid.UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[dict[str, str]]:
    await AuthService(db).revoke_session(
        session_id=session_id,
        user=user,
        context=build_request_context(request),
    )
    return ok({"status": "ok"})
