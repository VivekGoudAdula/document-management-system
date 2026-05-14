import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useAuthBootstrap } from '../hooks/useAuth';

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

export default function RequireAuth() {
  const { isAuthenticated, isHydrating } = useAuthStore();
  useAuthBootstrap();
  const location = useLocation();

  if (isHydrating) return <FullPageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}
