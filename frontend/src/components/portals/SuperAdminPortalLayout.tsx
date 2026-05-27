import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { normalizePortalRole } from '../../lib/roles';
import { defaultHomeForRole } from '../../lib/roles';
import EnterpriseWorkspace from '../layout/EnterpriseWorkspace';
import SuperAdminSidebar from './SuperAdminSidebar';

export default function SuperAdminPortalLayout() {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  const portal = normalizePortalRole(user.role);
  if (portal !== 'super_admin') {
    return <Navigate to={defaultHomeForRole(user.role)} replace />;
  }
  return (
    <EnterpriseWorkspace sidebar={<SuperAdminSidebar />}>
      <Outlet />
    </EnterpriseWorkspace>
  );
}
