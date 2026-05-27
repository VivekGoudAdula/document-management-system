import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { defaultHomeForRole, normalizePortalRole } from '../../lib/roles';
import EnterpriseWorkspace from '../layout/EnterpriseWorkspace';
import EmployeeSidebar from './EmployeeSidebar';
import { useEmployeeSessionSync } from '../../hooks/useEmployeeSession';

export default function EmployeePortalLayout() {
  useEmployeeSessionSync();
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  if (normalizePortalRole(user.role) !== 'workspace') {
    return <Navigate to={defaultHomeForRole(user.role)} replace />;
  }
  return (
    <EnterpriseWorkspace sidebar={<EmployeeSidebar />}>
      <Outlet />
    </EnterpriseWorkspace>
  );
}
