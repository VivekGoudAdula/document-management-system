import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import Navbar from '../Navbar';
import { useAuthStore } from '../../store/authStore';
import { useLogout } from '../../hooks/useAuth';

interface EnterpriseWorkspaceProps {
  sidebar: React.ReactNode;
  children: React.ReactNode;
}

export default function EnterpriseWorkspace({ sidebar, children }: EnterpriseWorkspaceProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const logout = useLogout();

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-ultrion-bg">
      {sidebar}

      <div className="flex-1 flex flex-col overflow-hidden">
        <Navbar
          user={user}
          onLogout={() => {
            logout();
            navigate('/');
          }}
        />

        <main className="flex-1 overflow-y-auto relative contents-scroll">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="h-full"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-ultrion-accent/5 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[30%] h-[30%] bg-sky-500/5 blur-[100px] rounded-full" />
      </div>
    </div>
  );
}
