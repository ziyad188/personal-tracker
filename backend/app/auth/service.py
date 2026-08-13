import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import User, UserRole, UserSession, UserSettings
from app.auth.repository import AuthRepository
from app.auth.schemas import SettingsUpdate, TokenPair
from app.auth.security import (
    access_token_seconds,
    create_access_token,
    generate_secret_token,
    hash_password,
    hash_token,
    is_expired,
    utc_now,
    verify_password,
)
from app.core.config import settings
from app.core.email import send_password_reset_email


@dataclass(frozen=True)
class RequestContext:
    ip_address: str | None
    user_agent: str | None


@dataclass(frozen=True)
class LoginResult:
    user: User
    tokens: TokenPair


class AuthService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.repository = AuthRepository(db)

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        try:
            yield
            await self.db.commit()
        except Exception:
            await self.db.rollback()
            raise

    async def bootstrap_initial_owner(self) -> None:
        if not settings.initial_owner_email or not settings.initial_owner_password:
            return

        async with self.transaction():
            existing_user = await self.repository.get_user_by_email(settings.initial_owner_email)
            if existing_user:
                return

            user = await self.repository.create_user(
                email=settings.initial_owner_email,
                full_name=settings.initial_owner_name,
                password_hash=hash_password(settings.initial_owner_password),
                role=UserRole.OWNER,
            )
            await self.repository.create_user_settings(user_id=user.id)
            await self.repository.create_audit_log(
                action="auth.owner_bootstrapped",
                resource_type="user",
                user_id=user.id,
                resource_id=user.id,
            )

    async def login(self, email: str, password: str, context: RequestContext) -> LoginResult:
        async with self.transaction():
            user = await self.repository.get_user_by_email(email)
            if not user or not user.is_active or not verify_password(password, user.password_hash):
                if user:
                    await self.repository.create_audit_log(
                        action="auth.login_failed",
                        resource_type="user",
                        user_id=user.id,
                        resource_id=user.id,
                        ip_address=context.ip_address,
                        user_agent=context.user_agent,
                    )
                    await self.db.commit()
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid email or password",
                )

            refresh_token = generate_secret_token()
            session = await self.repository.create_session(
                user_id=user.id,
                refresh_token_hash=hash_token(refresh_token),
                expires_at=utc_now() + timedelta(days=settings.refresh_token_days),
                user_agent=context.user_agent,
                ip_address=context.ip_address,
            )
            await self.repository.create_audit_log(
                action="auth.login_succeeded",
                resource_type="session",
                user_id=user.id,
                resource_id=session.id,
                ip_address=context.ip_address,
                user_agent=context.user_agent,
            )

            return LoginResult(
                user=user, tokens=self._create_token_pair(user.id, session.id, refresh_token)
            )

    async def refresh(self, refresh_token: str, context: RequestContext) -> TokenPair:
        async with self.transaction():
            session = await self.repository.get_session_by_refresh_hash(hash_token(refresh_token))
            if not session or session.revoked_at or is_expired(session.expires_at):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token"
                )

            user = await self.repository.get_user_by_id(session.user_id)
            if not user or not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token"
                )

            rotated_refresh_token = generate_secret_token()
            session.refresh_token_hash = hash_token(rotated_refresh_token)
            session.expires_at = utc_now() + timedelta(days=settings.refresh_token_days)
            session.updated_by = user.id

            await self.repository.create_audit_log(
                action="auth.refresh_rotated",
                resource_type="session",
                user_id=user.id,
                resource_id=session.id,
                ip_address=context.ip_address,
                user_agent=context.user_agent,
            )
            return self._create_token_pair(user.id, session.id, rotated_refresh_token)

    async def logout(
        self,
        *,
        current_session: UserSession,
        user: User,
        context: RequestContext,
    ) -> None:
        async with self.transaction():
            current_session.revoked_at = utc_now()
            current_session.updated_by = user.id
            await self.repository.create_audit_log(
                action="auth.logout",
                resource_type="session",
                user_id=user.id,
                resource_id=current_session.id,
                ip_address=context.ip_address,
                user_agent=context.user_agent,
            )

    async def request_password_reset(self, email: str, context: RequestContext) -> str | None:
        user_email: str | None = None
        raw_token: str | None = None

        async with self.transaction():
            user = await self.repository.get_user_by_email(email)
            if not user or not user.is_active:
                # Same code path regardless of whether the account exists, so the
                # response can't be used to enumerate registered emails.
                return None

            raw_token = generate_secret_token()
            reset_token = await self.repository.create_password_reset_token(
                user_id=user.id,
                token_hash=hash_token(raw_token),
                expires_at=utc_now() + timedelta(minutes=settings.password_reset_token_minutes),
            )
            await self.repository.create_audit_log(
                action="auth.password_reset_requested",
                resource_type="password_reset_token",
                user_id=user.id,
                resource_id=reset_token.id,
                ip_address=context.ip_address,
                user_agent=context.user_agent,
            )
            user_email = user.email

        if user_email and raw_token:
            reset_url = f"{settings.public_app_url}/reset-password?token={raw_token}"
            email_sent = await send_password_reset_email(to_email=user_email, reset_url=reset_url)
            # Dev convenience only: if SMTP isn't configured and we're in debug mode,
            # hand the raw token back directly instead of silently dropping it.
            if not email_sent and settings.debug:
                return raw_token

        return None

    async def reset_password(self, token: str, new_password: str, context: RequestContext) -> None:
        async with self.transaction():
            reset_token = await self.repository.get_password_reset_token(hash_token(token))
            if not reset_token or reset_token.used_at or is_expired(reset_token.expires_at):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid or expired reset token",
                )

            user = await self.repository.get_user_by_id(reset_token.user_id)
            if not user or not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid or expired reset token",
                )

            user.password_hash = hash_password(new_password)
            user.updated_by = user.id
            reset_token.used_at = utc_now()
            reset_token.updated_by = user.id
            await self.repository.create_audit_log(
                action="auth.password_reset_completed",
                resource_type="user",
                user_id=user.id,
                resource_id=user.id,
                ip_address=context.ip_address,
                user_agent=context.user_agent,
            )

    async def change_password(
        self,
        *,
        user: User,
        current_password: str,
        new_password: str,
        context: RequestContext,
    ) -> None:
        if not verify_password(current_password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is invalid"
            )

        async with self.transaction():
            user.password_hash = hash_password(new_password)
            user.updated_by = user.id
            await self.repository.create_audit_log(
                action="auth.password_changed",
                resource_type="user",
                user_id=user.id,
                resource_id=user.id,
                ip_address=context.ip_address,
                user_agent=context.user_agent,
            )

    async def list_sessions(self, user_id: uuid.UUID) -> list[UserSession]:
        return await self.repository.list_sessions(user_id)

    async def revoke_session(
        self,
        *,
        session_id: uuid.UUID,
        user: User,
        context: RequestContext,
    ) -> None:
        async with self.transaction():
            session = await self.repository.get_session_by_id(session_id)
            if not session or session.user_id != user.id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND, detail="Session not found"
                )

            session.revoked_at = utc_now()
            session.updated_by = user.id
            await self.repository.create_audit_log(
                action="auth.session_revoked",
                resource_type="session",
                user_id=user.id,
                resource_id=session.id,
                ip_address=context.ip_address,
                user_agent=context.user_agent,
            )

    async def get_or_create_settings(self, user: User) -> UserSettings:
        existing_settings = await self.repository.get_user_settings(user.id)
        if existing_settings:
            return existing_settings

        async with self.transaction():
            return await self.repository.create_user_settings(user_id=user.id)

    async def update_settings(self, user: User, payload: SettingsUpdate) -> UserSettings:
        async with self.transaction():
            user_settings = await self.repository.get_user_settings(user.id)
            if not user_settings:
                user_settings = await self.repository.create_user_settings(user_id=user.id)

            for key, value in payload.model_dump(exclude_unset=True).items():
                setattr(user_settings, key, value)

            user_settings.updated_by = user.id
            await self.repository.create_audit_log(
                action="settings.updated",
                resource_type="user_settings",
                user_id=user.id,
                resource_id=user_settings.id,
            )
            return user_settings

    def _create_token_pair(
        self,
        user_id: uuid.UUID,
        session_id: uuid.UUID,
        refresh_token: str,
    ) -> TokenPair:
        return TokenPair(
            access_token=create_access_token(user_id, session_id),
            refresh_token=refresh_token,
            expires_in=access_token_seconds(),
        )
