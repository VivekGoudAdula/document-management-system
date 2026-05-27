import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import LandingPage from './components/LandingPage';
import LoginPage from './components/LoginPage';
import AdminAuditPage from './components/admin/AdminAuditPage';
import AdminRetentionPage from './components/admin/AdminRetentionPage';
import AdminDepartmentsPage from './components/admin/AdminDepartmentsPage';
import AdminCategoriesPage from './components/admin/AdminCategoriesPage';
import AdminDocumentTypesPage from './components/admin/AdminDocumentTypesPage';
import AdminAnalyticsPage from './components/admin/AdminAnalyticsPage';
import DocumentsPage from './components/dms/DocumentsPage';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from './store/authStore';
import { useAuthBootstrap } from './hooks/useAuth';
import { defaultHomeForRole } from './lib/roles';
import AdminPortalLayout from './components/portals/AdminPortalLayout';
import SuperAdminPortalLayout from './components/portals/SuperAdminPortalLayout';
import EmployeePortalLayout from './components/portals/EmployeePortalLayout';
import SuperAdminDashboard from './components/super-admin/SuperAdminDashboard';
import SuperAdminOrganizationsPage from './components/super-admin/SuperAdminOrganizationsPage';
import SuperAdminCompanyAdminsPage from './components/super-admin/SuperAdminCompanyAdminsPage';
import SuperAdminPlatformAnalyticsPage from './components/super-admin/SuperAdminPlatformAnalyticsPage';
import AdminDashboard from './components/admin/AdminDashboard';
import AdminCompaniesPage from './components/admin/AdminCompaniesPage';
import AdminUsersPage from './components/admin/AdminUsersPage';
import AdminSettingsPage from './components/admin/AdminSettingsPage';
import AdminProcurementPage from './components/admin/AdminProcurementPage';
import AdminWorkflowsPage from './components/admin/AdminWorkflowsPage';
import EmployeeDashboard from './components/employee/EmployeeDashboard';
import EmployeeTasksPage from './components/employee/EmployeeTasksPage';
import EmployeeProfilePage from './components/employee/EmployeeProfilePage';
import ProcurementPage from './components/procurement/ProcurementPage';
import RequireAuth from './components/RequireAuth';

function FullPageLoader() {
  return (
    <div className="min-h-screen w-screen flex items-center justify-center bg-ultrion-bg">
      <div className="flex items-center gap-3 text-ultrion-text-muted">
        <Loader2 className="animate-spin" size={20} />
        <span className="text-sm font-bold tracking-widest uppercase">Initializing intelligence hub</span>
      </div>
    </div>
  );
}

function LandingGate() {
  const navigate = useNavigate();
  const { isAuthenticated, isHydrating, user } = useAuthStore();
  useAuthBootstrap();

  useEffect(() => {
    if (!isHydrating && isAuthenticated) navigate(defaultHomeForRole(user?.role), { replace: true });
  }, [isHydrating, isAuthenticated, user?.role, navigate]);

  if (isHydrating) return <FullPageLoader />;
  if (isAuthenticated) return null;

  return <LandingPage onLogin={() => navigate('/login')} />;
}

function AuthScreen() {
  const navigate = useNavigate();
  const { isAuthenticated, isHydrating, user } = useAuthStore();
  useAuthBootstrap();

  useEffect(() => {
    if (!isHydrating && isAuthenticated) navigate(defaultHomeForRole(user?.role), { replace: true });
  }, [isHydrating, isAuthenticated, user?.role, navigate]);

  if (isHydrating) return <FullPageLoader />;
  if (isAuthenticated) return null;

  return (
    <LoginPage
      onBack={() => navigate('/')}
      onSuccess={(u) => navigate(defaultHomeForRole(u.role), { replace: true })}
    />
  );
}

function PostAuthHome() {
  const user = useAuthStore((s) => s.user);
  return <Navigate to={defaultHomeForRole(user?.role)} replace />;
}

/** Old bookmarks: send users to the universal repository. */
function LegacyProcurementPathRedirect() {
  return <Navigate to="/employee/documents" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingGate />} />
      <Route path="/login" element={<AuthScreen />} />

      <Route element={<RequireAuth />}>
        <Route path="/dashboard" element={<PostAuthHome />} />
        <Route path="/procurement" element={<LegacyProcurementPathRedirect />} />
        <Route path="/procurement/:procId" element={<LegacyProcurementPathRedirect />} />

        <Route path="/super-admin" element={<SuperAdminPortalLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<SuperAdminDashboard />} />
          <Route path="organizations" element={<SuperAdminOrganizationsPage />} />
          <Route path="company-admins" element={<SuperAdminCompanyAdminsPage />} />
          <Route path="platform-analytics" element={<SuperAdminPlatformAnalyticsPage />} />
          <Route path="monitoring" element={<SuperAdminDashboard />} />
          <Route path="settings" element={<AdminSettingsPage />} />
        </Route>

        <Route path="/admin" element={<AdminPortalLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="documents/:docId" element={<DocumentsPage />} />
          <Route path="departments" element={<AdminDepartmentsPage />} />
          <Route path="categories" element={<AdminCategoriesPage />} />
          <Route path="document-types" element={<AdminDocumentTypesPage />} />
          <Route path="procurement" element={<AdminProcurementPage />} />
          <Route path="procurement/:procId" element={<AdminProcurementPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="workflows" element={<AdminWorkflowsPage />} />
          <Route path="audit" element={<AdminAuditPage />} />
          <Route path="analytics" element={<AdminAnalyticsPage />} />
          <Route path="retention" element={<AdminRetentionPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
        </Route>

        <Route path="/employee" element={<EmployeePortalLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<EmployeeDashboard />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="documents/:docId" element={<DocumentsPage />} />
          <Route path="categories/:categoryId" element={<DocumentsPage />} />
          <Route path="categories/:categoryId/:docId" element={<DocumentsPage />} />
          <Route path="ai-search" element={<Navigate to="/employee/dashboard" replace />} />
          <Route path="procurement" element={<ProcurementPage />} />
          <Route path="procurement/:procId" element={<ProcurementPage />} />
          <Route path="tasks" element={<EmployeeTasksPage />} />
          <Route path="profile" element={<EmployeeProfilePage />} />
        </Route>

        <Route path="*" element={<PostAuthHome />} />
      </Route>
    </Routes>
  );
}
