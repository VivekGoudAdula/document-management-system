import React from 'react';
import { Search, Bell, Sparkles, Command, LogOut } from 'lucide-react';
import type { AuthUser } from '../services/authService';

interface NavbarProps {
  onLogout?: () => void;
  user?: AuthUser | null;
  /** Employee portal: hide global search and AI copilot. */
  workspaceMode?: boolean;
}

export default function Navbar({ onLogout, user, workspaceMode = false }: NavbarProps) {
  const displayName = user?.full_name?.split(' ')[0] ?? 'Guest';
  const initial = (user?.full_name?.charAt(0) ?? 'G').toUpperCase();
  const role = (user?.role ?? 'guest').replace(/_/g, ' ');
  return (
    <header className="flex h-[72px] min-w-0 shrink-0 items-center justify-between gap-3 border-b border-ultrion-border bg-white px-4 sm:px-6 lg:px-8">
      {!workspaceMode ? (
        <div className="flex min-w-0 flex-1 items-center max-w-2xl">
          <div className="relative w-full group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-ultrion-text-muted transition-colors group-focus-within:text-ultrion-accent" size={18} />
            <input
              type="text"
              placeholder="Search documents, tags, entities, workflows..."
              className="w-full h-11 bg-ultrion-bg border border-ultrion-border rounded-xl pl-12 pr-12 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-ultrion-accent/5 focus:border-ultrion-accent group-hover:border-ultrion-text-muted/30"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 px-1.5 py-1 bg-white border border-ultrion-border rounded text-[10px] font-bold text-ultrion-text-muted select-none">
              <Command size={10} /> K
            </div>
          </div>
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 items-center">
          <p className="text-sm font-semibold text-ultrion-text-primary truncate">Document workspace</p>
        </div>
      )}

      <div className="flex shrink-0 items-center gap-2 sm:gap-4">
        {!workspaceMode ? (
          <>
            <button className="hidden items-center gap-2 rounded-xl bg-ultrion-navy px-3 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-ultrion-accent sm:flex lg:px-4">
              <Sparkles size={14} className="fill-current" />
              <span className="hidden lg:inline">AI Copilot</span>
            </button>
            <div className="w-[1px] h-6 bg-ultrion-border mx-2" />
          </>
        ) : null}

        <button className="w-10 h-10 flex items-center justify-center text-ultrion-text-secondary hover:bg-ultrion-bg rounded-xl transition-colors relative">
          <Bell size={20} />
          <span className="absolute top-2.5 right-2.5 w-2 h-2 bg-red-500 rounded-full border-2 border-white" />
        </button>

        <div className="flex items-center gap-2 pl-2">
          <div className="flex items-center gap-3 select-none">
            <div className="text-right">
              <p className="text-xs font-bold text-ultrion-text-primary">{displayName}</p>
              <p className="text-[10px] text-ultrion-text-muted font-medium uppercase tracking-wider">{role}</p>
            </div>
            <div
              className="w-10 h-10 rounded-xl bg-ultrion-accent/10 border border-ultrion-accent/20 flex items-center justify-center text-ultrion-accent font-bold"
              aria-hidden
            >
              {initial}
            </div>
          </div>
          {onLogout ? (
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              className="ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ultrion-border text-ultrion-text-secondary transition-colors hover:border-ultrion-accent hover:bg-ultrion-bg hover:text-ultrion-accent"
            >
              <LogOut size={18} />
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
