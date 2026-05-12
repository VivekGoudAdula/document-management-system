from __future__ import annotations

import time
from typing import Callable

import redis.asyncio as redis
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import get_settings


class RequestIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        request_id = request.headers.get("x-request-id") or f"req_{int(time.time() * 1000)}"
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["x-request-id"] = request_id
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app):  # type: ignore[no-untyped-def]
        super().__init__(app)
        self._client: redis.Redis | None = None

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        settings = get_settings()
        if not settings.RATE_LIMIT_ENABLED:
            return await call_next(request)

        if self._client is None:
            self._client = redis.from_url(settings.REDIS_URL, encoding="utf-8", decode_responses=True)

        ip = request.client.host if request.client else "unknown"
        key = f"rl:{ip}:{request.url.path}"
        current = await self._client.incr(key)
        if current == 1:
            await self._client.expire(key, settings.RATE_LIMIT_WINDOW_SECONDS)

        if current > settings.RATE_LIMIT_REQUESTS:
            return Response(status_code=429, content="Too Many Requests")

        return await call_next(request)

