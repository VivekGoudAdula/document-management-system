import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { normalizePortalRole } from '../../lib/roles';
import EnterpriseWorkspace from '../layout/EnterpriseWorkspace';
import AdminSidebar from './AdminSidebar';

export default function AdminPortalLayout() {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (normalizePortalRole(user.role) !== 'admin') {
    return <Navigate to="/employee/dashboard" replace />;
  }
  return (
    <EnterpriseWorkspace sidebar={<AdminSidebar />}>
      <Outlet />
    </EnterpriseWorkspace>
  );
}
