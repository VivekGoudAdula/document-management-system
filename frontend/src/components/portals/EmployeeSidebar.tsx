import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  Search,
  ListTodo,
  UserCircle,
  Hexagon,
  LogOut,
} from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';
import { useLogout } from '../../hooks/useAuth';

const ITEMS = [
  { to: '/employee/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/employee/documents', label: 'Documents', icon: FileText },
  { to: '/employee/ai-search', label: 'AI search', icon: Search },
  { to: '/employee/tasks', label: 'My tasks', icon: ListTodo },
  { to: '/employee/profile', label: 'Profile', icon: UserCircle },
] as const;

function activeClass(pathname: string, to: string) {
  if (to === '/employee/dashboard') return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

export default function EmployeeSidebar() {
  const location = useLocation();
  const pathname = location.pathname;
  const navigate = useNavigate();
  const logout = useLogout();

  return (
    <aside className="w-[260px] h-screen bg-ultrion-navy border-r border-white/5 flex flex-col shrink-0 overflow-y-auto">
      <div className="p-6 pb-8 border-b border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-ultrion-accent rounded-xl flex items-center justify-center border border-white/10">
            <Hexagon className="text-white fill-white" size={24} />
          </div>
          <div>
            <h1 className="text-white text-lg font-bold tracking-tight">ULTRION DMS</h1>
            <p className="text-[10px] text-white/40 font-bold tracking-widest uppercase">Operations</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 p-4 mt-2 space-y-1">
        <h3 className="px-4 mb-2 text-[10px] font-bold tracking-[0.1em] text-white/30 uppercase">Workspace</h3>
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeClass(pathname, item.to);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={() => cn('sidebar-link w-full text-sm', active && 'active')}
            >
              <Icon size={18} />
              <span>{item.label}</span>
              {active && (
                <motion.div
                  layoutId="employee-active-pill"
                  className="ml-auto w-1 h-4 bg-ultrion-accent rounded-full"
                />
              )}
            </NavLink>
          );
        })}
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
