import React from 'react';
import { Search, Bell, Sparkles, Command } from 'lucide-react';

interface NavbarProps {
  onLogout?: () => void;
}

export default function Navbar({ onLogout }: NavbarProps) {
  return (
    <header className="h-[72px] bg-white border-b border-ultrion-border flex items-center justify-between px-8 shrink-0">
      <div className="flex items-center flex-1 max-w-2xl">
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

      <div className="flex items-center gap-4">
        <button className="flex items-center gap-2 px-4 py-2 bg-ultrion-navy text-white rounded-xl text-xs font-semibold hover:bg-ultrion-accent transition-all shadow-sm">
          <Sparkles size={14} className="fill-current" />
          <span>AI Copilot</span>
        </button>

        <div className="w-[1px] h-6 bg-ultrion-border mx-2" />

        <button className="w-10 h-10 flex items-center justify-center text-ultrion-text-secondary hover:bg-ultrion-bg rounded-xl transition-colors relative">
          <Bell size={20} />
          <span className="absolute top-2.5 right-2.5 w-2 h-2 bg-red-500 rounded-full border-2 border-white" />
        </button>

        <div 
          onClick={onLogout}
          className="flex items-center gap-3 pl-2 cursor-pointer hover:opacity-80 transition-opacity"
        >
          <div className="text-right">
            <p className="text-xs font-bold text-ultrion-text-primary">Global Ops</p>
            <p className="text-[10px] text-ultrion-text-muted font-medium">Compliance Workspace</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-ultrion-accent/10 border border-ultrion-accent/20 flex items-center justify-center text-ultrion-accent font-bold">
            G
          </div>
        </div>
      </div>
    </header>
  );
}
