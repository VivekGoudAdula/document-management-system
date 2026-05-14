import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { sidebarNavForRole } from '../constants';
import { cn } from '../lib/utils';
import { LogOut, ChevronDown, Hexagon, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useAuthStore } from '../store/authStore';

function isNavActive(path: string, pathname: string) {
  const href = `/${path}`;
  if (path === 'repository') return pathname.startsWith('/repository');
  if (path === 'procurement') return pathname.startsWith('/procurement');
  if (path.startsWith('admin/')) return pathname === href || pathname.startsWith(`${href}/`);
  return pathname === href;
}

export default function Sidebar() {
  const location = useLocation();
  const pathname = location.pathname;
  const user = useAuthStore((s) => s.user);
  const nav = sidebarNavForRole(user?.role);

  const main = nav.filter((i) => i.section === 'main');
  const intel = nav.filter((i) => i.section === 'intelligence');
  const enterprise = nav.filter((i) => i.section === 'enterprise');

  const renderSection = (title: string, items: typeof nav) => (
    <div className="mb-6">
      <h3 className="px-4 mb-2 text-[10px] font-bold tracking-[0.1em] text-white/30 uppercase">{title}</h3>
      <div className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          const to = `/${item.path}`;
          const active = isNavActive(item.path, pathname);
          return (
            <NavLink
              key={`${item.section}-${item.id}-${item.path}`}
              to={to}
              className={() =>
                cn('sidebar-link w-full text-sm', active && 'active')
              }
            >
              <Icon size={18} />
              <span>{item.label}</span>
              {active && (
                <motion.div
                  layoutId="active-pill"
                  className="ml-auto w-1 h-4 bg-ultrion-accent rounded-full"
                />
              )}
            </NavLink>
          );
        })}
      </div>
    </div>
  );

  return (
    <aside className="w-[260px] h-screen bg-ultrion-navy border-r border-white/5 flex flex-col shrink-0 overflow-y-auto">
      <div className="p-6 pb-8 border-b border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-ultrion-accent rounded-xl flex items-center justify-center border border-white/10">
            <Hexagon className="text-white fill-white" size={24} />
          </div>
          <div>
            <h1 className="text-white text-lg font-bold tracking-tight">ULTRION DMS</h1>
            <p className="text-[10px] text-white/40 font-bold tracking-widest uppercase">Internal Operations</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 p-4 mt-4">
        {renderSection('Operations', main)}
        {intel.length > 0 && renderSection('Intelligence', intel)}
        {enterprise.length > 0 && renderSection('Enterprise Control', enterprise)}
      </nav>

      <div className="p-4 border-t border-white/5 space-y-2">
        <button
          type="button"
          className="flex items-center justify-between w-full p-3 rounded-xl hover:bg-white/5 transition-colors group"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-white/70 font-bold text-xs">
              {user?.full_name?.charAt(0).toUpperCase() ?? 'U'}
            </div>
            <div className="text-left min-w-0">
              <p className="text-white text-xs font-semibold truncate">{user?.full_name ?? 'User'}</p>
              <p className="text-[10px] text-white/40 truncate uppercase tracking-wider">
                {user?.role?.replace(/_/g, ' ') ?? ''}
              </p>
            </div>
          </div>
          <ChevronDown size={14} className="text-white/40 group-hover:text-white shrink-0" />
        </button>

        <div className="flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-6 h-6 rounded-full bg-ultrion-pill flex items-center justify-center border border-white/10 shrink-0">
              <Users size={12} className="text-white/60" />
            </div>
            <span className="text-white/60 text-xs truncate">Tenant session</span>
          </div>
          <span className="text-white/25" title="Use header to sign out">
            <LogOut size={16} />
          </span>
        </div>
      </div>
    </aside>
  );
}
