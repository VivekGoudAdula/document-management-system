from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import AnyUrl, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # App
    APP_NAME: str = "Ultrion DMS"
    ENV: Literal["local", "dev", "staging", "prod"] = "local"
    API_V1_PREFIX: str = "/api/v1"
    ALLOWED_ORIGINS: list[str] = Field(default_factory=lambda: ["http://localhost:3000"])
    UPLOAD_DIR: str = "app/uploads"
    MAX_UPLOAD_MB: int = 25

    # Security / JWT
    JWT_ACCESS_TOKEN_TTL_SECONDS: int = 15 * 60
    JWT_SECRET_KEY: str = Field(default="change-me", description="Set in .env for prod.")
    JWT_ALGORITHM: Literal["HS256"] = "HS256"
    PASSWORD_BCRYPT_ROUNDS: int = 12

    # Mongo
    MONGODB_URI: AnyUrl = "mongodb://localhost:27017"
    MONGODB_DB: str = "ultrion_dms"


@lru_cache
def get_settings() -> Settings:
    return Settings()

