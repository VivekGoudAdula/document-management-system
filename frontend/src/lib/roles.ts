/** Map persisted / legacy roles to portal roles (admin | employee). */
export type PortalRole = 'admin' | 'employee';

export function normalizePortalRole(role: string | undefined): PortalRole {
  if (!role) return 'employee';
  const r = role.toLowerCase();
  if (r === 'admin' || r === 'super_admin' || r === 'company_admin') return 'admin';
  return 'employee';
}

export function defaultHomeForRole(role: string | undefined): string {
  return normalizePortalRole(role) === 'admin' ? '/admin/dashboard' : '/employee/dashboard';
}
