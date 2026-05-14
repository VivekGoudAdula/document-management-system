import { useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { authService, type LoginPayload, type LoginResponse } from '../services/authService';
import { useAuthStore } from '../store/authStore';
import { extractApiError } from '../lib/axios';
import { getStoredToken } from '../lib/auth';

export function useLogin(options?: { onSuccess?: (data: LoginResponse) => void }) {
  const setSession = useAuthStore((s) => s.setSession);
  return useMutation<LoginResponse, unknown, LoginPayload>({
    mutationFn: (payload) => authService.login(payload),
    onSuccess: (data) => {
      setSession(data.user, data.token);
      toast.success(`Welcome back, ${data.user.full_name.split(' ')[0]}`);
      options?.onSuccess?.(data);
    },
    onError: (error) => {
      toast.error(extractApiError(error, 'Login failed'));
    },
  });
}

/**
 * Hydrates the auth store from the persisted token by calling /auth/me.
 * Should be invoked once at the app root.
 */
export function useAuthBootstrap() {
  const token = useAuthStore((s) => s.token) ?? getStoredToken();
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const setHydrating = useAuthStore((s) => s.setHydrating);

  const enabled = !!token;

  const query = useQuery({
    // Include token so switching accounts does not reuse a cached /me from the previous user.
    queryKey: ['auth', 'me', token ?? ''],
    queryFn: () => authService.me(),
    enabled,
    retry: false,
    staleTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    if (!enabled) {
      setHydrating(false);
      return;
    }
    if (query.isSuccess && query.data?.user) {
      setUser(query.data.user);
    } else if (query.isError) {
      logout();
    }
  }, [enabled, query.isSuccess, query.isError, query.data, setUser, logout, setHydrating]);

  return query;
}

export function useLogout() {
  const logout = useAuthStore((s) => s.logout);
  return () => {
    logout();
    toast.success('Signed out');
  };
}
