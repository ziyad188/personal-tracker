import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.models import AuditLog, PasswordResetToken, User, UserRole, UserSession, UserSettings


class AuthRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_user_by_email(self, email: str) -> User | None:
        result = await self.db.scalars(select(User).where(User.email == email.lower()))
        return result.first()

    async def get_user_by_id(self, user_id: uuid.UUID) -> User | None:
        return await self.db.get(User, user_id)

    async def create_user(
        self,
        *,
        email: str,
        full_name: str,
        password_hash: str,
        role: UserRole = UserRole.OWNER,
    ) -> User:
        user = User(
            email=email.lower(),
            full_name=full_name,
            password_hash=password_hash,
            role=role,
        )
        self.db.add(user)
        await self.db.flush()
        return user

    async def create_session(
        self,
        *,
        user_id: uuid.UUID,
        refresh_token_hash: str,
        expires_at: datetime,
        user_agent: str | None,
        ip_address: str | None,
    ) -> UserSession:
        session = UserSession(
            user_id=user_id,
            created_by=user_id,
            updated_by=user_id,
            refresh_token_hash=refresh_token_hash,
            expires_at=expires_at,
            user_agent=user_agent,
            ip_address=ip_address,
        )
        self.db.add(session)
        await self.db.flush()
        return session

    async def get_session_by_refresh_hash(self, refresh_token_hash: str) -> UserSession | None:
        result = await self.db.scalars(
            select(UserSession).where(UserSession.refresh_token_hash == refresh_token_hash)
        )
        return result.first()

    async def get_session_by_id(self, session_id: uuid.UUID) -> UserSession | None:
        return await self.db.get(UserSession, session_id)

    async def list_sessions(self, user_id: uuid.UUID) -> list[UserSession]:
        result = await self.db.scalars(
            select(UserSession)
            .where(UserSession.user_id == user_id)
            .order_by(UserSession.created_at.desc())
        )
        return list(result)

    async def get_user_settings(self, user_id: uuid.UUID) -> UserSettings | None:
        result = await self.db.scalars(select(UserSettings).where(UserSettings.user_id == user_id))
        return result.first()

    async def create_user_settings(
        self,
        *,
        user_id: uuid.UUID,
        base_currency: str = "INR",
        timezone: str = "UTC",
    ) -> UserSettings:
        settings = UserSettings(
            user_id=user_id,
            created_by=user_id,
            updated_by=user_id,
            base_currency=base_currency,
            timezone=timezone,
        )
        self.db.add(settings)
        await self.db.flush()
        return settings

    async def create_password_reset_token(
        self,
        *,
        user_id: uuid.UUID,
        token_hash: str,
        expires_at: datetime,
    ) -> PasswordResetToken:
        reset_token = PasswordResetToken(
            user_id=user_id,
            created_by=user_id,
            updated_by=user_id,
            token_hash=token_hash,
            expires_at=expires_at,
        )
        self.db.add(reset_token)
        await self.db.flush()
        return reset_token

    async def get_password_reset_token(self, token_hash: str) -> PasswordResetToken | None:
        result = await self.db.scalars(
            select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
        )
        return result.first()

    async def create_audit_log(
        self,
        *,
        action: str,
        resource_type: str,
        user_id: uuid.UUID | None = None,
        resource_id: uuid.UUID | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
        detail: str | None = None,
    ) -> AuditLog:
        audit_log = AuditLog(
            user_id=user_id,
            created_by=user_id,
            updated_by=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            ip_address=ip_address,
            user_agent=user_agent,
            detail=detail,
        )
        self.db.add(audit_log)
        await self.db.flush()
        return audit_log
