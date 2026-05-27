"""Role → permission strings for JWT and authorization hints."""

from typing import FrozenSet

from app.models.user_model import EnterpriseRole, normalize_role

ROLE_PERMISSIONS: dict[str, FrozenSet[str]] = {
    EnterpriseRole.SUPER_ADMIN.value: frozenset(
        {
            "platform:manage",
            "companies:manage",
            "company_admins:manage",
            "analytics:platform",
            "monitoring:system",
            "settings:platform",
        }
    ),
    EnterpriseRole.COMPANY_ADMIN.value: frozenset(
        {
            "users:manage",
            "users:read",
            "departments:manage",
            "documents:company",
            "workflows:configure",
            "retention:manage",
            "audit:company",
            "analytics:company",
            "settings:company",
            "categories:manage",
            "document_types:manage",
        }
    ),
    EnterpriseRole.DEPARTMENT_POC.value: frozenset(
        {
            "users:department",
            "documents:department",
            "workflows:approve",
            "audit:department",
            "analytics:department",
            "profile:self",
        }
    ),
    EnterpriseRole.EMPLOYEE.value: frozenset(
        {
            "documents:assigned",
            "workflows:participate",
            "ai:search",
            "profile:self",
            "audit:own",
        }
    ),
}


def permissions_for_role(role: str) -> list[str]:
    r = normalize_role(role)
    return sorted(ROLE_PERMISSIONS.get(r, frozenset()))
