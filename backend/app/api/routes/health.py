from datetime import UTC, datetime

from fastapi import APIRouter
from sqlalchemy import text

from app.core.config import settings
from app.core.responses import ApiResponse, ok
from app.db.session import async_session

router = APIRouter()


@router.get("/health", response_model=ApiResponse[dict[str, str]])
async def health() -> ApiResponse[dict[str, str]]:
    return ok(
        {
            "status": "ok",
            "service": settings.app_name,
            "version": settings.app_version,
            "timestamp": datetime.now(UTC).isoformat(),
        }
    )


@router.get("/health/db", response_model=ApiResponse[dict[str, str]])
async def database_health() -> ApiResponse[dict[str, str]]:
    async with async_session() as session:
        await session.execute(text("SELECT 1"))

    return ok({"status": "ok"})
