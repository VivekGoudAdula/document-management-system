from __future__ import annotations

from beanie import Indexed
from pydantic import Field

from app.core.permissions import Permission, RoleName, ROLE_PERMISSIONS
from app.models.base import BaseDoc


class Role(BaseDoc):
    name: Indexed(str) = Field(description="Role slug, e.g. admin, manager")
    permissions: list[Permission] = Field(default_factory=list)
    system: bool = True

    class Settings:
        name = "roles"

    @staticmethod
    def system_roles() -> list["Role"]:
        roles: list[Role] = []
        for rname, perms in ROLE_PERMISSIONS.items():
            roles.append(
                Role(
                    name=str(rname),
                    permissions=list(perms),
                    system=True,
                )
            )
        return roles

