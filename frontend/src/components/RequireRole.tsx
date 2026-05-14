import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { defaultHomeForRole, normalizePortalRole } from '../lib/roles';

interface RequireRoleProps {
  allow: string[];
  children: React.ReactNode;
}

export default function RequireRole({ allow, children }: RequireRoleProps) {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  const r = normalizePortalRole(user.role);
  const allowed = allow.map((x) => normalizePortalRole(x));
  if (!allowed.includes(r)) {
    return <Navigate to={defaultHomeForRole(user.role)} replace />;
  }
  return <>{children}</>;
}