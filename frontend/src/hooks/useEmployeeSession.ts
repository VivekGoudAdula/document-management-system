import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { authService } from '../services/authService';
import { useAuthStore } from '../store/authStore';
import { getStoredToken } from '../lib/auth';

/**
 * Keeps the employee workspace session in sync with /auth/me (department_id, company_id).
 */
export function useEmployeeSessionSync() {
  const token = useAuthStore((s) => s.token) ?? getStoredToken();
  const setUser = useAuthStore((s) => s.setUser);

  const meQ = useQuery({
    queryKey: ['auth', 'me', 'employee-sync', token ?? ''],
    queryFn: () => authService.me(),
    enabled: Boolean(token),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  useEffect(() => {
    if (meQ.data?.user) setUser(meQ.data.user);
  }, [meQ.data?.user, setUser]);

  return meQ;
}
