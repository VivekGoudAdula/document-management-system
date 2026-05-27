import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  FileText,
  ListTodo,
  UserCircle,
  Hexagon,
  LogOut,
  FolderOpen,
  Loader2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';
import { useLogout } from '../../hooks/useAuth';
import { useAuthStore } from '../../store/authStore';
import { dmsConfigService } from '../../services/dmsConfigService';

export const EMPLOYEE_CATEGORIES_QUERY_KEY = 'employee-workspace-categories';

const STATIC_ITEMS = [
  { to: '/employee/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/employee/documents', label: 'Documents', icon: FileText, end: false },
  { to: '/employee/tasks', label: 'My tasks', icon: ListTodo, end: true },
  { to: '/employee/profile', label: 'Profile', icon: UserCircle, end: true },
] as const;

function navActive(pathname: string, to: string, end: boolean) {
  if (end) return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

export default function EmployeeSidebar() {
  const location = useLocation();
  const pathname = location.pathname;
  const navigate = useNavigate();
  const logout = useLogout();
  const user = useAuthStore((s) => s.user);
  const departmentId = user?.department_id?.trim() ?? '';
  const departmentLabel = user?.department?.trim() || 'Workspace';

  const categoriesQ = useQuery({
    queryKey: [EMPLOYEE_CATEGORIES_QUERY_KEY, departmentId],
    queryFn: async () => (await dmsConfigService.workspaceCategories({ department_id: departmentId })).data,
    enabled: Boolean(departmentId),
    staleTime: 30_000,
  });

  const categories = (categoriesQ.data?.items ?? []).filter((c) => c.is_active);

  return (
    <aside className="w-[260px] h-screen bg-ultrion-navy border-r border-white/5 flex flex-col shrink-0 overflow-y-auto">
      <div className="p-6 pb-8 border-b border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-ultrion-accent rounded-xl flex items-center justify-center border border-white/10">
            <Hexagon className="text-white fill-white" size={24} />
          </div>
          <div>
            <h1 className="text-white text-lg font-bold tracking-tight">ULTRION DMS</h1>
            <p className="text-[10px] text-white/40 font-bold tracking-widest uppercase truncate max-w-[140px]">
              {departmentLabel}
            </p>
          </div>
        </div>
      </div>

      <nav className="flex-1 p-4 mt-2 space-y-1">
        <h3 className="px-4 mb-2 text-[10px] font-bold tracking-[0.1em] text-white/30 uppercase">Workspace</h3>

        <NavLink
          to="/employee/dashboard"
          className={() => cn('sidebar-link w-full text-sm', navActive(pathname, '/employee/dashboard', true) && 'active')}
        >
          <LayoutDashboard size={18} />
          <span>Dashboard</span>
          {navActive(pathname, '/employee/dashboard', true) && (
            <motion.div layoutId="employee-active-pill" className="ml-auto w-1 h-4 bg-ultrion-accent rounded-full" />
          )}
        </NavLink>

        <div className="pt-3 pb-1">
          <p className="px-4 text-[10px] font-bold tracking-[0.1em] text-white/30 uppercase">Categories</p>
        </div>

        {!departmentId ? (
          <p className="px-4 py-2 text-[11px] leading-relaxed text-white/40">No department assigned.</p>
        ) : categoriesQ.isLoading ? (
          <div className="flex items-center gap-2 px-4 py-2 text-white/40 text-xs">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            Loading…
          </div>
        ) : categories.length === 0 ? (
          <p className="px-4 py-2 text-[11px] leading-relaxed text-white/40">No categories yet for your department.</p>
        ) : (
          categories.map((cat) => {
            const to = `/employee/categories/${cat.id}`;
            const active = pathname === to || pathname.startsWith(`${to}/`);
            return (
              <NavLink key={cat.id} to={to} className={() => cn('sidebar-link w-full text-sm', active && 'active')}>
                <FolderOpen size={18} />
                <span className="truncate">{cat.name}</span>
                {active && (
                  <motion.div layoutId="employee-active-pill" className="ml-auto w-1 h-4 bg-ultrion-accent rounded-full" />
                )}
              </NavLink>
            );
          })
        )}

        <div className="pt-2">
          {STATIC_ITEMS.filter((i) => i.to !== '/employee/dashboard').map((item) => {
            const Icon = item.icon;
            const active = navActive(pathname, item.to, item.end);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={() => cn('sidebar-link w-full text-sm', active && 'active')}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {active && (
                  <motion.div layoutId="employee-active-pill" className="ml-auto w-1 h-4 bg-ultrion-accent rounded-full" />
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <div className="p-4 border-t border-white/5">
        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/');
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-bold text-white/90 transition-colors hover:bg-white/10 hover:text-white"
        >
          <LogOut size={18} />
          Sign out
        </button>
      </div>
    </aside>
  );
}
