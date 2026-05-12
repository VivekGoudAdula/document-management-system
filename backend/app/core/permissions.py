from __future__ import annotations

from enum import StrEnum


class RoleName(StrEnum):
    SUPER_ADMIN = "super_admin"
    ADMIN = "admin"
    MANAGER = "manager"
    REVIEWER = "reviewer"
    VIEWER = "viewer"
    GUEST = "guest"


class Permission(StrEnum):
    UPLOAD = "upload"
    READ = "read"
    EDIT = "edit"
    APPROVE = "approve"
    DELETE = "delete"
    EXPORT = "export"
    MANAGE_USERS = "manage_users"
    MANAGE_WORKFLOWS = "manage_workflows"


ROLE_PERMISSIONS: dict[RoleName, set[Permission]] = {
    RoleName.SUPER_ADMIN: set(Permission),
    RoleName.ADMIN: {
        Permission.UPLOAD,
        Permission.READ,
        Permission.EDIT,
        Permission.APPROVE,
        Permission.DELETE,
        Permission.EXPORT,
        Permission.MANAGE_USERS,
        Permission.MANAGE_WORKFLOWS,
    },
    RoleName.MANAGER: {
        Permission.UPLOAD,
        Permission.READ,
        Permission.EDIT,
        Permission.APPROVE,
        Permission.EXPORT,
        Permission.MANAGE_WORKFLOWS,
    },
    RoleName.REVIEWER: {Permission.READ, Permission.APPROVE},
    RoleName.VIEWER: {Permission.READ, Permission.EXPORT},
    RoleName.GUEST: {Permission.READ},
}

