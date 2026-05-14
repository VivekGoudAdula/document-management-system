from functools import cached_property, lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    MONGO_URL: str = "mongodb://localhost:27017"
    DATABASE_NAME: str = "ultrion_dms"

    JWT_SECRET: str = "ultrion_super_secret_key"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10080  # 7 days

    UPLOAD_DIR: str = "uploads"
    MAX_UPLOAD_BYTES: int = 25 * 1024 * 1024  # 25MB

    # Optional demo governance records (set AUDIT_RETENTION_SEED=true in .env)
    AUDIT_RETENTION_SEED: bool = False

    # Stored as a comma-separated string in the env to keep pydantic-settings
    # parsing simple. Use `cors_origins` to get the list form.
    CORS_ORIGINS: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:5173,http://127.0.0.1:5173"
    )

    @cached_property
    def cors_origins(self) -> List[str]:
        parsed = [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]
        if parsed:
            return parsed
        # Misconfigured .env (empty CORS_ORIGINS) would block browsers entirely.
        return [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]

    @cached_property
    def upload_root(self) -> Path:
        path = BACKEND_ROOT / self.UPLOAD_DIR
        path.mkdir(parents=True, exist_ok=True)
        return path.resolve()


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
