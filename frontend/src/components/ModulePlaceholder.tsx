import React from 'react';
import { LayoutDashboard } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { findNavLabel } from '../constants';
import { defaultHomeForRole } from '../lib/roles';
import { useAuthStore } from '../store/authStore';

interface ModulePlaceholderProps {
  moduleId: string;
}

export default function ModulePlaceholder({ moduleId }: ModulePlaceholderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const title = findNavLabel(moduleId);
  const home = location.pathname.startsWith('/admin')
    ? '/admin/dashboard'
    : defaultHomeForRole(user?.role);

  return (
    <div className="flex-1 flex flex-col items-center justify-center h-full p-20 text-center">
      <LayoutDashboard size={64} className="text-ultrion-text-muted/20 mb-6" />
      <h3 className="text-2xl font-bold text-ultrion-text-primary">{title}</h3>
      <p className="text-ultrion-text-muted mt-2 max-w-md">
        This enterprise module is currently being indexed by the AI core. Repository and dashboard are fully operational.
      </p>
      <button
        type="button"
        onClick={() => navigate(home)}
        className="mt-8 px-6 py-2 bg-ultrion-navy text-white rounded-xl text-sm font-bold shadow-lg"
      >
        Return to portal home
      </button>
    </div>
  );
}
