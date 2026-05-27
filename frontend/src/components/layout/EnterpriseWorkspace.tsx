import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import Navbar from '../Navbar';
import { useAuthStore } from '../../store/authStore';
import { useLogout } from '../../hooks/useAuth';
import { isWorkspaceUser } from '../../lib/roles';

interface EnterpriseWorkspaceProps {
  sidebar: React.ReactNode;
  children: React.ReactNode;
}

const SIDEBAR_WIDTH = '260px';

export default function EnterpriseWorkspace({ sidebar, children }: EnterpriseWorkspaceProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const logout = useLogout();

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden bg-ultrion-bg">
      <div className="fixed inset-y-0 left-0 z-30 w-[260px] shrink-0">{sidebar}</div>

      {/* pl offsets fixed sidebar; min-w-0 lets flex children shrink and scroll */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col" style={{ paddingLeft: SIDEBAR_WIDTH }}>
        <Navbar
          user={user}
          workspaceMode={isWorkspaceUser(user?.role)}
          onLogout={() => {
            logout();
            navigate('/');
          }}
        />

        <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="mx-auto box-border w-full min-w-0 max-w-[1600px] px-5 py-6 sm:px-6 lg:px-8 lg:py-8"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute left-[-10%] top-[-10%] h-[40%] w-[40%] rounded-full bg-ultrion-accent/5 blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] h-[30%] w-[30%] rounded-full bg-sky-500/5 blur-[100px]" />
      </div>
    </div>
  );
}
