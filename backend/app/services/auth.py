from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status

from app.core.config import get_settings
from app.core.security import (
    TokenPair,
    create_access_token,
    create_refresh_token,
    hash_password,
    random_token_urlsafe,
    secure_compare,
    verify_password,
)
from app.models.audit import AuditLog
from app.models.sessions import Session
from app.models.users import User


class AuthService:
    async def login(self, *, email: str, password: str, ip: str, user_agent: str):
        settings = get_settings()
        user = await User.find_one(User.email == email, fetch_links=True)
        if not user:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

        if user.lockout_until and user.lockout_until > datetime.now(tz=timezone.utc):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account locked")

        if not verify_password(password, user.password_hash):
            user.failed_login_attempts += 1
            if user.failed_login_attempts >= settings.AUTH_MAX_FAILED_ATTEMPTS:
                user.lockout_until = datetime.now(tz=timezone.utc) + timedelta(seconds=settings.AUTH_LOCKOUT_SECONDS)
            await user.save()
            await AuditLog(
                org=user.org,
                user=user,
                ip=ip,
                action="auth.login_failed",
                subject_type="user",
                subject_id=str(user.id),
                meta={"email": email},
            ).insert()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

        user.failed_login_attempts = 0
        user.lockout_until = None
        await user.save()

        session = Session(
            user=user,
            org=user.org,
            ip=ip,
            user_agent=user_agent,
            active=True,
            refresh_jti=random_token_urlsafe(24),
            refresh_expires_at=datetime.now(tz=timezone.utc)
            + timedelta(seconds=settings.JWT_REFRESH_TOKEN_TTL_SECONDS),
        )
        await session.insert()

        access, access_ttl = create_access_token(
            subject=str(user.id),
            org_id=str(user.org.id),
            roles=user.roles,
            session_id=str(session.id),
        )
        refresh, _refresh_ttl = create_refresh_token(
            subject=str(user.id),
            org_id=str(user.org.id),
            session_id=str(session.id),
            token_id=session.refresh_jti,
        )

        await AuditLog(
            org=user.org,
            user=user,
            ip=ip,
            action="auth.login",
            subject_type="session",
            subject_id=str(session.id),
            meta={},
        ).insert()

        return {
            "access_token": access,
            "refresh_token": refresh,
            "token_type": "bearer",
            "expires_in": access_ttl,
            "user_id": str(user.id),
            "org_id": str(user.org.id),
            "roles": user.roles,
        }

    async def refresh(self, *, refresh_token: str) -> TokenPair:
        from app.core.security import decode_token  # local import

        settings = get_settings()
        try:
            payload = decode_token(refresh_token)
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token") from exc

        if payload.get("typ") != "refresh":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")

        session_id = payload.get("sid")
        user_id = payload.get("sub")
        org_id = payload.get("org")
        jti = payload.get("jti")
        if not session_id or not user_id or not org_id or not jti:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token payload")

        session = await Session.get(session_id, fetch_links=True)
        if not session or not session.active or str(session.org.id) != str(org_id):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")

        if not secure_compare(session.refresh_jti, str(jti)):
            # Rotation mismatch -> revoke session (possible token theft)
            session.active = False
            await session.save()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token revoked")

        user = await User.get(user_id, fetch_links=True)
        if not user or not user.active or str(user.org.id) != str(org_id):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive")

        # Rotate refresh token id
        session.refresh_jti = random_token_urlsafe(24)
        session.refresh_expires_at = datetime.now(tz=timezone.utc) + timedelta(seconds=settings.JWT_REFRESH_TOKEN_TTL_SECONDS)
        await session.save()

        access, access_ttl = create_access_token(
            subject=str(user.id),
            org_id=str(user.org.id),
            roles=user.roles,
            session_id=str(session.id),
        )
        refresh, _refresh_ttl = create_refresh_token(
            subject=str(user.id),
            org_id=str(user.org.id),
            session_id=str(session.id),
            token_id=session.refresh_jti,
        )

        await AuditLog(
            org=user.org,
            user=user,
            ip=session.ip,
            action="auth.refresh",
            subject_type="session",
            subject_id=str(session.id),
            meta={},
        ).insert()

        return TokenPair(access_token=access, refresh_token=refresh, expires_in=access_ttl)

    async def logout(self, *, refresh_token: str) -> None:
        from app.core.security import decode_token  # local import

        try:
            payload = decode_token(refresh_token)
        except Exception:  # noqa: BLE001
            return
        if payload.get("typ") != "refresh":
            return
        session_id = payload.get("sid")
        if not session_id:
            return
        session = await Session.get(session_id, fetch_links=True)
        if not session:
            return
        session.active = False
        await session.save()

        await AuditLog(
            org=session.org,
            user=session.user,
            ip=session.ip,
            action="auth.logout",
            subject_type="session",
            subject_id=str(session.id),
            meta={},
        ).insert()


def get_auth_service() -> AuthService:
    return AuthService()


async def seed_admin(*, email: str, password: str, org_id: str) -> User:
    # Optional helper for scripts/tests.
    from app.models.orgs import Organization

    org = await Organization.get(org_id)
    if not org:
        raise ValueError("org not found")
    existing = await User.find_one(User.email == email, User.org.id == org.id)
    if existing:
        return existing
    user = User(email=email, password_hash=hash_password(password), org=org, roles=["admin"], active=True)
    await user.insert()
    return user

