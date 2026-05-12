from __future__ import annotations

from fastapi import HTTPException, status

from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User


class AuthService:
    async def signup(self, *, full_name: str, email: str, password: str, role: str):
        existing = await User.find_one(User.email == email)
        if existing:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

        user = User(
            full_name=full_name,
            email=email,
            password_hash=hash_password(password),
            role=role,  # type: ignore[arg-type]
        )
        await user.insert()

        token, _ttl = create_access_token(subject=str(user.id), role=user.role)
        return token, user

    async def login(self, *, email: str, password: str):
        user = await User.find_one(User.email == email)
        if not user or not verify_password(password, user.password_hash):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

        token, _ttl = create_access_token(subject=str(user.id), role=user.role)
        return token, user


def get_auth_service() -> AuthService:
    return AuthService()

