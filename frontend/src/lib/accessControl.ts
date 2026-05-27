import type { AuthUser } from '../services/authService';

export type AccessScope = 'department' | 'custom' | 'company';

export function normalizeAccessScope(user?: Pick<AuthUser, 'access_scope'> | null): AccessScope {
  const s = (user?.access_scope || 'department').toLowerCase();
  if (s === 'custom' || s === 'company') return s;
  return 'department';
}

export function hasCompanyDocumentAccess(user?: AuthUser | null): boolean {
  if (!user) return false;
  if (user.role === 'super_admin' || user.role === 'company_admin') return true;
  if (user.can_view_all_company_documents) return true;
  return normalizeAccessScope(user) === 'company';
}

export function hasCrossDepartmentAccess(user?: AuthUser | null): boolean {
  if (!user) return false;
  if (user.role === 'super_admin' || user.role === 'company_admin') return true;
  if (hasCompanyDocumentAccess(user)) return true;
  return normalizeAccessScope(user) === 'custom';
}

export function canPickDepartmentFilter(user?: AuthUser | null): boolean {
  if (!user) return false;
  if (user.role === 'company_admin' || user.role === 'super_admin') return true;
  return hasCrossDepartmentAccess(user);
}
