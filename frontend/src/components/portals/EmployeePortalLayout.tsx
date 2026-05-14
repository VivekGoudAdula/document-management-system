import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { normalizePortalRole } from '../../lib/roles';
import EnterpriseWorkspace from '../layout/EnterpriseWorkspace';
import EmployeeSidebar from './EmployeeSidebar';

export default function EmployeePortalLayout() {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (normalizePortalRole(user.role) !== 'employee') {
    return <Navigate to="/admin/dashboard" replace />;
  }
  return (
    <EnterpriseWorkspace sidebar={<EmployeeSidebar />}>
      <Outlet />
    </EnterpriseWorkspace>
  );
}
