/** Enterprise portal routing by canonical role. */
export type PortalRole = 'super_admin' | 'company_admin' | 'workspace';

export function normalizeRole(role: string | undefined): string {
  if (!role) return 'employee';
  const r = role.toLowerCase();
  if (r === 'admin') return 'super_admin';
  return r;
}

export function normalizePortalRole(role: string | undefined): PortalRole {
  const r = normalizeRole(role);
  if (r === 'super_admin') return 'super_admin';
  if (r === 'company_admin') return 'company_admin';
  return 'workspace';
}

export function defaultHomeForRole(role: string | undefined): string {
  const portal = normalizePortalRole(role);
  if (portal === 'super_admin') return '/super-admin/dashboard';
  if (portal === 'company_admin') return '/admin/dashboard';
  return '/employee/dashboard';
}

export function isCompanyAdmin(role: string | undefined): boolean {
  return normalizePortalRole(role) === 'company_admin';
}

export function isSuperAdmin(role: string | undefined): boolean {
  return normalizePortalRole(role) === 'super_admin';
}

export function isWorkspaceUser(role: string | undefined): boolean {
  return normalizePortalRole(role) === 'workspace';
}

export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  company_admin: 'Company Admin',
  department_poc: 'Department POC',
  employee: 'Employee',
};
