import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { AuthUser } from '../services/authService';
import { clearAuth, setStoredToken } from '../lib/auth';

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isHydrating: boolean;
  setSession: (user: AuthUser, token: string) => void;
  setUser: (user: AuthUser) => void;
  setHydrating: (value: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isHydrating: true,
      setSession: (user, token) => {
        setStoredToken(token);
        set({ user, token, isAuthenticated: true, isHydrating: false });
      },
      setUser: (user) => set({ user, isAuthenticated: true, isHydrating: false }),
      setHydrating: (value) => set({ isHydrating: value }),
      logout: () => {
        clearAuth();
        set({ user: null, token: null, isAuthenticated: false, isHydrating: false });
      },
    }),
    {
      name: 'ultrion-auth-store',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ user: state.user, token: state.token, isAuthenticated: state.isAuthenticated }),
    },
  ),
);

if (typeof window !== 'undefined') {
  window.addEventListener('auth:logout', () => {
    useAuthStore.getState().logout();
  });
}
