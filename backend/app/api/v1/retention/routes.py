from __future__ import annotations

from fastapi import APIRouter, Depends

from app.services.deps import current_user


router = APIRouter()


@router.get("/health")
async def retention_health(_user=Depends(current_user)):
    return {"ok": True, "module": "retention"}

