from __future__ import annotations

from motor.motor_asyncio import AsyncIOMotorClient
from beanie import init_beanie

from app.core.config import get_settings


class Database:
    client: AsyncIOMotorClient | None = None


db = Database()


async def connect_to_mongo() -> None:
    settings = get_settings()
    db.client = AsyncIOMotorClient(str(settings.MONGODB_URI))

    from app.models.document import Document  # noqa: WPS433
    from app.models.user import User  # noqa: WPS433

    await init_beanie(
        database=db.client[settings.MONGODB_DB],
        document_models=[
            User,
            Document,
        ],
    )


async def close_mongo_connection() -> None:
    if db.client is not None:
        db.client.close()
        db.client = None

