from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.auth.models import User
from app.auth.schemas import SettingsRead, SettingsUpdate
from app.auth.service import AuthService
from app.core.responses import ApiResponse, ok
from app.db.session import get_db

router = APIRouter()


@router.get("", response_model=ApiResponse[SettingsRead])
async def get_settings(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SettingsRead]:
    user_settings = await AuthService(db).get_or_create_settings(user)
    return ok(SettingsRead.model_validate(user_settings))


@router.patch("", response_model=ApiResponse[SettingsRead])
async def update_settings(
    payload: SettingsUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ApiResponse[SettingsRead]:
    user_settings = await AuthService(db).update_settings(user, payload)
    return ok(SettingsRead.model_validate(user_settings))
