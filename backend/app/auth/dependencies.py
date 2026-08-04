import uuid

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User, UserSession
from app.auth.repository import AuthRepository
from app.auth.security import decode_access_token, is_expired
from app.db.session import get_db

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_auth_context(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> tuple[User, UserSession]:
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required"
        )

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(payload["sub"])
        session_id = uuid.UUID(payload["sid"])
    except (KeyError, ValueError, jwt.PyJWTError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token"
        ) from exc

    repository = AuthRepository(db)
    user = await repository.get_user_by_id(user_id)
    session = await repository.get_session_by_id(session_id)

    if (
        not user
        or not user.is_active
        or not session
        or session.user_id != user.id
        or session.revoked_at
        or is_expired(session.expires_at)
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token")

    return user, session


async def get_current_user(
    context: tuple[User, UserSession] = Depends(get_current_auth_context),
) -> User:
    return context[0]


async def get_current_session(
    context: tuple[User, UserSession] = Depends(get_current_auth_context),
) -> UserSession:
    return context[1]


def request_context_from_request(request: Request) -> tuple[str | None, str | None]:
    ip_address = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")
    return ip_address, user_agent
