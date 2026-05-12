import React from 'react';
import { NAV_ITEMS } from '../constants';
import { cn } from '../lib/utils';
import { LogOut, ChevronDown, Hexagon, Users } from 'lucide-react';
import { motion } from 'motion/react';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export default function Sidebar({ activeTab, setActiveTab }: SidebarProps) {
  const renderSection = (title: string, section: 'main' | 'intelligence' | 'admin') => (
    <div className="mb-6">
      <h3 className="px-4 mb-2 text-[10px] font-bold tracking-[0.1em] text-white/30 uppercase">
        {title}
      </h3>
      <div className="space-y-1">
        {NAV_ITEMS.filter(item => item.section === section).map(item => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={cn(
                "sidebar-link w-full text-sm",
                isActive && "active"
              )}
            >
              <Icon size={18} />
              <span>{item.label}</span>
              {isActive && (
                <motion.div 
                  layoutId="active-pill"
                  className="ml-auto w-1 h-4 bg-ultrion-accent rounded-full"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <aside className="w-[260px] h-screen bg-ultrion-navy border-r border-white/5 flex flex-col shrink-0 overflow-y-auto">
      <div className="p-6 pb-8 border-b border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-ultrion-accent rounded-xl flex items-center justify-center shadow-[0_0_20px_rgba(53,99,255,0.3)]">
            <Hexagon className="text-white fill-white" size={24} />
          </div>
          <div>
            <h1 className="text-white text-lg font-bold tracking-tight">ULTRION DMS</h1>
            <p className="text-[10px] text-ultrion-accent font-bold tracking-widest uppercase">AI Document Ops</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 p-4 mt-4">
        {renderSection("Main Navigation", "main")}
        {renderSection("Intelligence", "intelligence")}
        {renderSection("Admin", "admin")}
      </nav>

      <div className="p-4 border-t border-white/5 space-y-2">
        <button className="flex items-center justify-between w-full p-3 rounded-xl hover:bg-white/5 transition-colors group">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-500 font-bold text-xs">
              TE
            </div>
            <div className="text-left">
              <p className="text-white text-xs font-semibold">Tesla Enterprise</p>
              <p className="text-[10px] text-white/40">Premium Tier</p>
            </div>
          </div>
          <ChevronDown size={14} className="text-white/40 group-hover:text-white" />
        </button>

        <div className="flex items-center justify-between px-3 py-2">
          <div className="flex items-center gap-3">
             <div className="w-6 h-6 rounded-full bg-ultrion-pill flex items-center justify-center border border-white/10">
                <Users size={12} className="text-white/60" />
             </div>
             <span className="text-white/60 text-xs">A. Baker (Admin)</span>
          </div>
          <button className="text-white/40 hover:text-red-400 transition-colors">
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}
