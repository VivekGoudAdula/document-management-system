"""Role → permission strings for JWT and authorization hints (two-role enterprise model)."""

from typing import FrozenSet

ROLE_PERMISSIONS: dict[str, FrozenSet[str]] = {
    "admin": frozenset(
        {
            "users:manage",
            "users:read",
            "procurement:all",
            "documents:all",
            "workflows:configure",
            "retention:manage",
            "audit:read",
            "analytics:system",
            "settings:system",
            "companies:manage",
        }
    ),
    "employee": frozenset(
        {
            "procurement:assigned",
            "documents:assigned",
            "workflows:participate",
            "ai:search",
            "profile:self",
        }
    ),
}


def permissions_for_role(role: str) -> list[str]:
    r = role if role in ROLE_PERMISSIONS else "employee"
    return sorted(ROLE_PERMISSIONS.get(r, frozenset()))
