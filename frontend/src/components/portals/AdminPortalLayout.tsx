import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { defaultHomeForRole, normalizePortalRole } from '../../lib/roles';
import EnterpriseWorkspace from '../layout/EnterpriseWorkspace';
import AdminSidebar from './AdminSidebar';

export default function AdminPortalLayout() {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  const portal = normalizePortalRole(user.role);
  if (portal !== 'company_admin') {
    return <Navigate to={defaultHomeForRole(user.role)} replace />;
  }
  return (
    <EnterpriseWorkspace sidebar={<AdminSidebar />}>
      <Outlet />
    </EnterpriseWorkspace>
  );
}
