import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Loader2, Plus, Pencil, UserX, KeyRound, Search } from 'lucide-react';
import { toast } from 'sonner';
import { adminService, type AdminUserRow } from '../../services/adminService';
import { companyService } from '../../services/companyService';
import { extractApiError } from '../../lib/axios';
import { cn } from '../../lib/utils';
import { StaffDepartmentSelect } from './StaffDepartmentSelect';

function safeFormat(iso: string) {
  try {
    return format(new Date(iso), 'MMM d, yyyy');
  } catch {
    return '—';
  }
}

export default function AdminUsersPage() {
  const qc = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<AdminUserRow | null>(null);
  const [resetUser, setResetUser] = useState<AdminUserRow | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const listQ = useQuery({
    queryKey: ['admin', 'users', debouncedSearch],
    queryFn: () => adminService.listUsers({ search: debouncedSearch || undefined, role: 'employee' }),
  });

  const toggleM = useMutation({
    mutationFn: (id: string) => adminService.toggleUserStatus(id),
    onSuccess: () => {
      toast.success('User status updated');
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const items = (listQ.data?.items ?? []).filter((u) => u.role === 'employee');

  return (
    <div className="p-8 flex flex-col gap-8">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">User management</h2>
          <p className="text-sm text-ultrion-text-secondary mt-1 max-w-2xl">
            Provision operational accounts, control access, and maintain the employee directory.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-ultrion-navy text-white rounded-xl text-sm font-bold shadow-sm hover:bg-ultrion-accent transition-colors shrink-0"
        >
          <Plus size={18} />
          Create employee
        </button>
      </div>

      <div className="enterprise-card p-5">
        <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Search employees</label>
        <div className="relative mt-2 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={16} />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Name, email, department…"
            className="w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg pl-10 pr-3 text-sm outline-none focus:border-ultrion-accent"
          />
        </div>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-ultrion-bg/40 border-b border-ultrion-border">
                <th className="table-cell text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">
                  Employee
                </th>
                <th className="table-cell text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">
                  Email
                </th>
                <th className="table-cell text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">
                  Department
                </th>
                <th className="table-cell text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">
                  Designation
                </th>
                <th className="table-cell text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">
                  Status
                </th>
                <th className="table-cell text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">
                  Created
                </th>
                <th className="table-cell text-right text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {listQ.isLoading && (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-ultrion-text-muted">
                    <Loader2 className="animate-spin inline mr-2" size={18} />
                    Loading directory…
                  </td>
                </tr>
              )}
              {!listQ.isLoading &&
                items.map((row) => (
                  <tr key={row.id} className="border-b border-ultrion-border hover:bg-ultrion-accent/[0.02]">
                    <td className="table-cell font-semibold text-ultrion-text-primary">{row.full_name}</td>
                    <td className="table-cell text-sm text-ultrion-text-secondary">{row.email}</td>
                    <td className="table-cell text-sm">{row.department || '—'}</td>
                    <td className="table-cell text-sm">{row.designation || '—'}</td>
                    <td className="table-cell">
                      <span
                        className={cn(
                          'text-[10px] font-bold px-2 py-1 rounded-md border uppercase tracking-wide',
                          row.is_active === false
                            ? 'border-red-200 bg-red-50 text-red-800'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800',
                        )}
                      >
                        {row.is_active === false ? 'Inactive' : 'Active'}
                      </span>
                    </td>
                    <td className="table-cell text-xs text-ultrion-text-secondary">
                      {row.created_at ? safeFormat(row.created_at) : '—'}
                    </td>
                    <td className="table-cell text-right">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          title="Edit"
                          onClick={() => setEditUser(row)}
                          className="p-2 rounded-lg text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          title="Deactivate / activate"
                          onClick={() => {
                            if (!window.confirm(`Toggle active status for ${row.email}?`)) return;
                            toggleM.mutate(row.id);
                          }}
                          className="p-2 rounded-lg text-ultrion-text-muted hover:text-red-600 hover:bg-red-50"
                        >
                          <UserX size={16} />
                        </button>
                        <button
                          type="button"
                          title="Reset password"
                          onClick={() => setResetUser(row)}
                          className="p-2 rounded-lg text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5"
                        >
                          <KeyRound size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!listQ.isLoading && items.length === 0 && (
          <div className="py-16 text-center text-sm text-ultrion-text-muted">No employees match your filters.</div>
        )}
      </div>

      {createOpen && (
        <CreateEmployeeModal
          onClose={() => setCreateOpen(false)}
          onCreated={async () => {
            setCreateOpen(false);
            await qc.invalidateQueries({ queryKey: ['admin', 'users'] });
          }}
        />
      )}

      {editUser && (
        <EditEmployeeModal
          user={editUser}
          onClose={() => setEditUser(null)}
          onSaved={async () => {
            setEditUser(null);
            await qc.invalidateQueries({ queryKey: ['admin', 'users'] });
          }}
        />
      )}

      {resetUser && (
        <ResetPasswordModal
          user={resetUser}
          onClose={() => setResetUser(null)}
          onDone={async () => {
            setResetUser(null);
            await qc.invalidateQueries({ queryKey: ['admin', 'users'] });
          }}
        />
      )}
    </div>
  );
}

function CreateEmployeeModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void | Promise<void>;
}) {
  const [companyId, setCompanyId] = useState('');
  const [full_name, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('');
  const [designation, setDesignation] = useState('');

  const companiesQ = useQuery({
    queryKey: ['companies'],
    queryFn: () => companyService.list(),
  });

  const m = useMutation({
    mutationFn: () =>
      adminService.createUser({
        full_name,
        email,
        password,
        role: 'employee',
        company_id: companyId.trim() || undefined,
        department,
        designation,
      }),
    onSuccess: async () => {
      toast.success('Employee created');
      await onCreated();
    },
    onError: (e) => toast.error(extractApiError(e, 'Create failed')),
  });

  return (
    <div className="fixed inset-0 z-[80] bg-ultrion-navy/60 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-ultrion-border flex items-center justify-between">
          <h3 className="text-sm font-bold">Create employee</h3>
          <button type="button" onClick={onClose} className="text-ultrion-text-muted text-sm font-bold">
            Close
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Organization</label>
            <select
              value={companyId}
              onChange={(e) => {
                setCompanyId(e.target.value);
                setDepartment('');
              }}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
            >
              <option value="">Select company…</option>
              {(companiesQ.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company_name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-ultrion-text-muted">Required — department list comes from this company&apos;s DMS directory.</p>
          </div>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Full name</label>
            <input
              value={full_name}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Department</label>
            <div className="mt-2">
              <StaffDepartmentSelect
                id="create-employee-department"
                companyId={companyId}
                value={department}
                onChange={setDepartment}
                className="w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
              />
            </div>
            <p className="mt-1 text-[11px] text-ultrion-text-muted">Optional. Only departments configured for the selected company.</p>
          </div>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Designation</label>
            <input
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
          <p className="text-[11px] text-ultrion-text-muted">Role is fixed to employee for new accounts.</p>
        </div>
        <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-ultrion-text-muted">
            Cancel
          </button>
          <button
            type="button"
            disabled={m.isPending || !companyId.trim() || !full_name.trim() || !email.trim() || password.length < 8}
            onClick={() => m.mutate()}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-40"
          >
            {m.isPending ? 'Saving…' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditEmployeeModal({
  user,
  onClose,
  onSaved,
}: {
  user: AdminUserRow;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const [full_name, setFullName] = useState(user.full_name);
  const [department, setDepartment] = useState(user.department ?? '');
  const [designation, setDesignation] = useState(user.designation ?? '');

  const m = useMutation({
    mutationFn: () => adminService.updateUser(user.id, { full_name, department, designation }),
    onSuccess: async () => {
      toast.success('Employee updated');
      await onSaved();
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  return (
    <div className="fixed inset-0 z-[80] bg-ultrion-navy/60 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-ultrion-border flex items-center justify-between">
          <h3 className="text-sm font-bold">Edit employee</h3>
          <button type="button" onClick={onClose} className="text-ultrion-text-muted text-sm font-bold">
            Close
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Email</label>
            <p className="mt-2 text-sm text-ultrion-text-secondary">{user.email}</p>
          </div>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Full name</label>
            <input
              value={full_name}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Department</label>
            {user.company_id ? (
              <div className="mt-2">
                <StaffDepartmentSelect
                  id="edit-employee-department"
                  companyId={user.company_id}
                  value={department}
                  onChange={setDepartment}
                  className="w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
                />
              </div>
            ) : (
              <input
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
              />
            )}
            <p className="mt-1 text-[11px] text-ultrion-text-muted">
              {user.company_id
                ? "Optional. Departments from DMS configuration for this employee's company."
                : 'Assign a company to this user to pick from configured departments.'}
            </p>
          </div>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Designation</label>
            <input
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-ultrion-text-muted">
            Cancel
          </button>
          <button
            type="button"
            disabled={m.isPending}
            onClick={() => m.mutate()}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

function ResetPasswordModal({
  user,
  onClose,
  onDone,
}: {
  user: AdminUserRow;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [new_password, setNewPassword] = useState('');

  const m = useMutation({
    mutationFn: () => adminService.resetPassword(user.id, new_password),
    onSuccess: async () => {
      toast.success('Password reset');
      await onDone();
    },
    onError: (e) => toast.error(extractApiError(e, 'Reset failed')),
  });

  return (
    <div className="fixed inset-0 z-[80] bg-ultrion-navy/60 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="bg-white w-full max-w-md rounded-2xl border border-ultrion-border shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-ultrion-border flex items-center justify-between">
          <h3 className="text-sm font-bold">Reset password</h3>
          <button type="button" onClick={onClose} className="text-ultrion-text-muted text-sm font-bold">
            Close
          </button>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-sm text-ultrion-text-secondary">Set a new password for {user.email}</p>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
              New password
            </label>
            <input
              type="password"
              value={new_password}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-ultrion-text-muted">
            Cancel
          </button>
          <button
            type="button"
            disabled={m.isPending || new_password.length < 8}
            onClick={() => m.mutate()}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-40"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
