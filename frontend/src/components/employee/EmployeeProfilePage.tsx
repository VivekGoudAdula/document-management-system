import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { employeeService } from '../../services/employeeService';
import { extractApiError } from '../../lib/axios';
import { useAuthStore } from '../../store/authStore';
import { format } from 'date-fns';

export default function EmployeeProfilePage() {
  const qc = useQueryClient();
  const storeUser = useAuthStore((s) => s.user);
  const profileQ = useQuery({ queryKey: ['employee', 'profile'], queryFn: () => employeeService.getProfile() });
  const u = profileQ.data?.user ?? storeUser;

  const [current_password, setCurrent] = useState('');
  const [new_password, setNewPass] = useState('');

  const pwdM = useMutation({
    mutationFn: () => employeeService.changePassword(current_password, new_password),
    onSuccess: async () => {
      toast.success('Password updated');
      setCurrent('');
      setNewPass('');
      await qc.invalidateQueries({ queryKey: ['employee', 'profile'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Could not update password')),
  });

  return (
    <div className="p-8 space-y-8 max-w-3xl">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Profile</h2>
        <p className="text-sm text-ultrion-text-secondary mt-1">Your identity, role, and security preferences.</p>
      </div>

      <div className="enterprise-card p-6 space-y-4">
        <h3 className="text-sm font-bold text-ultrion-text-primary">Account</h3>
        {u ? (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Full name</dt>
              <dd className="mt-1 font-semibold text-ultrion-text-primary">{u.full_name}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Email</dt>
              <dd className="mt-1 text-ultrion-text-secondary">{u.email}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Department</dt>
              <dd className="mt-1 text-ultrion-text-secondary">{u.department || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Designation</dt>
              <dd className="mt-1 text-ultrion-text-secondary">{u.designation || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Last login</dt>
              <dd className="mt-1 text-ultrion-text-secondary">
                {u.last_login_at ? formatSafe(u.last_login_at) : '—'}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-ultrion-text-muted">Loading profile…</p>
        )}
      </div>

      <div className="enterprise-card p-6 space-y-4">
        <h3 className="text-sm font-bold text-ultrion-text-primary">Change password</h3>
        <div>
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Current password</label>
          <input
            type="password"
            value={current_password}
            onChange={(e) => setCurrent(e.target.value)}
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">New password</label>
          <input
            type="password"
            value={new_password}
            onChange={(e) => setNewPass(e.target.value)}
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
          />
        </div>
        <button
          type="button"
          disabled={pwdM.isPending || new_password.length < 8 || !current_password}
          onClick={() => pwdM.mutate()}
          className="px-5 py-2.5 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-40"
        >
          Update password
        </button>
      </div>

      <div className="enterprise-card p-6">
        <h3 className="text-sm font-bold text-ultrion-text-primary mb-2">Activity history</h3>
        <p className="text-xs text-ultrion-text-secondary leading-relaxed">
          Per-user audit trails will appear here as the compliance service connects. Procurement uploads and AI
          processing events are already captured in the platform audit log for administrators.
        </p>
      </div>
    </div>
  );
}

function formatSafe(iso: string) {
  try {
    return format(new Date(iso), 'MMM d, yyyy HH:mm');
  } catch {
    return '—';
  }
}
