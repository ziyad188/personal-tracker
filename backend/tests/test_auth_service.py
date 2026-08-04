from collections.abc import AsyncIterator

import pytest
from app.auth.models import AuditLog
from app.auth.security import hash_password
from app.auth.service import AuthService, RequestContext
from app.db.base import Base
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine


@pytest.fixture
async def session() -> AsyncIterator[AsyncSession]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as db:
        yield db

    await engine.dispose()


async def create_owner(session: AsyncSession, email: str = "owner@example.com"):
    service = AuthService(session)
    async with service.transaction():
        user = await service.repository.create_user(
            email=email,
            full_name="Owner",
            password_hash=hash_password("correct-password"),
        )
        await service.repository.create_user_settings(user_id=user.id)
    return user


@pytest.mark.asyncio
async def test_login_refresh_rotation_and_logout(session: AsyncSession) -> None:
    user = await create_owner(session)
    user_id = user.id
    context = RequestContext(ip_address="127.0.0.1", user_agent="pytest")
    service = AuthService(session)

    login_result = await service.login("owner@example.com", "correct-password", context)
    old_refresh_token = login_result.tokens.refresh_token

    rotated_tokens = await service.refresh(old_refresh_token, context)
    assert rotated_tokens.refresh_token != old_refresh_token

    with pytest.raises(HTTPException):
        await service.refresh(old_refresh_token, context)

    sessions = await service.list_sessions(user_id)
    assert len(sessions) == 1

    fresh_user = await service.repository.get_user_by_id(user_id)
    assert fresh_user is not None
    await service.logout(current_session=sessions[0], user=fresh_user, context=context)
    assert sessions[0].revoked_at is not None


@pytest.mark.asyncio
async def test_password_reset_changes_password_and_writes_audit_logs(
    session: AsyncSession,
) -> None:
    await create_owner(session)
    context = RequestContext(ip_address="127.0.0.1", user_agent="pytest")
    service = AuthService(session)

    reset_token = await service.request_password_reset("owner@example.com", context)
    assert reset_token is not None

    await service.reset_password(reset_token, "new-password", context)
    login_result = await service.login("owner@example.com", "new-password", context)
    assert login_result.user.email == "owner@example.com"

    with pytest.raises(HTTPException):
        await service.login("owner@example.com", "correct-password", context)

    audit_count = await session.scalar(select(func.count(AuditLog.id)))
    assert audit_count is not None
    assert audit_count >= 4


@pytest.mark.asyncio
async def test_settings_update_is_user_owned(session: AsyncSession) -> None:
    user = await create_owner(session)
    service = AuthService(session)

    settings = await service.get_or_create_settings(user)
    assert settings.base_currency == "INR"

    from app.auth.schemas import SettingsUpdate

    updated = await service.update_settings(
        user,
        SettingsUpdate(base_currency="inr", timezone="Asia/Kolkata"),
    )
    assert updated.user_id == user.id
    assert updated.base_currency == "INR"
    assert updated.timezone == "Asia/Kolkata"
