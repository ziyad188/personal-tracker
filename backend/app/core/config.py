from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Personal Finance API"
    app_version: str = "0.1.0"
    environment: str = "development"
    debug: bool = Field(default=True, validation_alias="APP_DEBUG")
    database_url: str = "postgresql+asyncpg://tracker:tracker@localhost:5432/personal_tracker"
    cors_origins: str = (
        "http://localhost:3000,http://localhost:8080," "http://127.0.0.1:3000,http://127.0.0.1:8080"
    )
    create_tables_on_startup: bool = False
    log_level: str = "INFO"
    auth_secret_key: str = "change-this-development-secret"
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    password_reset_token_minutes: int = 30
    initial_owner_email: str | None = None
    initial_owner_password: str | None = None
    initial_owner_name: str = "Owner"

    public_app_url: str = "http://localhost:3000"
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    smtp_use_tls: bool = True

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
