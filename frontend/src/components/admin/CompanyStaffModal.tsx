import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Ban, KeyRound, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { ASSIGNABLE_ROLES, SUPER_ASSIGNABLE_ROLES } from '../../constants';
import { userService, type CreateUserPayload, type UpdateUserPayload } from '../../services/userService';
import type { AuthUser } from '../../services/authService';
import type { CompanyRow } from '../../services/companyService';
import { extractApiError } from '../../lib/axios';
import { FormRow, formInputClass, STAFF_FIELD_HINTS } from '../forms/AdminFormFields';
import { StaffDepartmentSelect } from './StaffDepartmentSelect';

/** Client-side email check; server still validates with EmailStr. */
const SIMPLE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatRole(role: string) {
  return role.replace(/_/g, ' ');
}

interface CompanyStaffModalProps {
  company: CompanyRow | null;
  isOpen: boolean;
  onClose: () => void;
  isSuperAdmin: boolean;
}

export default function CompanyStaffModal({ company, isOpen, onClose, isSuperAdmin }: CompanyStaffModalProps) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [editUser, setEditUser] = useState<AuthUser | null>(null);
  const [resetFor, setResetFor] = useState<AuthUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetPwdError, setResetPwdError] = useState('');
  const [staffCreateErrors, setStaffCreateErrors] = useState<
    Partial<Record<'full_name' | 'email' | 'password' | 'role' | 'department' | 'designation', string>>
  >({});

  const [createForm, setCreateForm] = useState<CreateUserPayload>({
    full_name: '',
    email: '',
    password: '',
    role: 'employee',
    company_id: '',
    department: '',
    designation: '',
  });

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (!isOpen) {
      setSearch('');
      setDebounced('');
      setAddOpen(false);
      setEditUser(null);
      setResetFor(null);
      setNewPassword('');
      setResetPwdError('');
      setStaffCreateErrors({});
    }
  }, [isOpen]);

  useEffect(() => {
    if (company?.id) {
      setCreateForm((f) => ({ ...f, company_id: company.id }));
    }
  }, [company?.id]);

  const usersQ = useQuery({
    queryKey: ['admin', 'users', 'company', company?.id, debounced],
    queryFn: () =>
      userService.list({
        company_id: company!.id,
        search: debounced || undefined,
      }),
    enabled: isOpen && !!company?.id,
  });

  const createM = useMutation({
    mutationFn: () => {
      const payload: CreateUserPayload = {
        ...createForm,
        company_id: company!.id,
      };
      if (!isSuperAdmin && payload.role === 'super_admin') payload.role = 'employee';
      return userService.create(payload);
    },
    onSuccess: async () => {
      toast.success('Staff member added');
      setAddOpen(false);
      setStaffCreateErrors({});
      setCreateForm({
        full_name: '',
        email: '',
        password: '',
        role: 'employee',
        company_id: company!.id,
        department: '',
        designation: '',
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      await qc.invalidateQueries({ queryKey: ['admin', 'companies'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Could not create user')),
  });

  const toggleM = useMutation({
    mutationFn: (id: string) => userService.toggleStatus(id),
    onSuccess: async () => {
      toast.success('Status updated');
      await qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      await qc.invalidateQueries({ queryKey: ['admin', 'companies'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const resetM = useMutation({
    mutationFn: () => userService.resetPassword(resetFor!.id, newPassword),
    onSuccess: async () => {
      toast.success('Password reset');
      setResetFor(null);
      setNewPassword('');
    },
    onError: (e) => toast.error(extractApiError(e, 'Reset failed')),
  });

  const deleteM = useMutation({
    mutationFn: (id: string) => userService.remove(id),
    onSuccess: async () => {
      toast.success('User removed');
      await qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      await qc.invalidateQueries({ queryKey: ['admin', 'companies'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Delete failed')),
  });

  const updateM = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateUserPayload }) => userService.update(id, payload),
    onSuccess: async () => {
      toast.success('User updated');
      setEditUser(null);
      await qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  if (!isOpen || !company) return null;

  const items = usersQ.data?.items ?? [];
  const roleOptions = isSuperAdmin ? SUPER_ASSIGNABLE_ROLES.filter((r) => r.value !== 'super_admin') : ASSIGNABLE_ROLES;

  type StaffCreateField = 'full_name' | 'email' | 'password' | 'role' | 'department' | 'designation';

  function patchCreateField(field: StaffCreateField, value: string) {
    setCreateForm((s) => ({ ...s, [field]: value }));
    setStaffCreateErrors((errs) => {
      if (errs[field] == null) return errs;
      const rest = { ...errs };
      delete rest[field];
      return rest;
    });
  }

  function validateStaffCreate(): boolean {
    const e: Partial<Record<StaffCreateField, string>> = {};
    const fn = createForm.full_name.trim();
    const em = createForm.email.trim();
    const pw = createForm.password;
    const dept = createForm.department.trim();
    const des = createForm.designation.trim();
    if (!fn) e.full_name = 'Full name is required.';
    else if (fn.length > 120) e.full_name = 'Use at most 120 characters.';
    if (!em) e.email = 'Email is required.';
    else if (!SIMPLE_EMAIL.test(em)) e.email = 'Enter a valid email address.';
    if (!pw) e.password = 'Password is required.';
    else if (pw.length < 8) e.password = 'Password must be at least 8 characters.';
    else if (pw.length > 128) e.password = 'Use at most 128 characters.';
    if (!createForm.role?.trim()) e.role = 'Role is required.';
    if (dept.length > 120) e.department = 'Use at most 120 characters.';
    if (des.length > 120) e.designation = 'Use at most 120 characters.';
    setStaffCreateErrors(e);
    return Object.keys(e).length === 0;
  }

  function submitStaffCreate() {
    if (!validateStaffCreate()) return;
    createM.mutate();
  }

  function submitPasswordReset() {
    const pw = newPassword;
    if (pw.length < 8) {
      setResetPwdError('Password must be at least 8 characters.');
      return;
    }
    if (pw.length > 128) {
      setResetPwdError('Use at most 128 characters.');
      return;
    }
    setResetPwdError('');
    resetM.mutate();
  }

  return (
    <div className="fixed inset-0 z-[90] bg-ultrion-navy/55 flex items-center justify-center p-4 md:p-8">
      <div className="bg-white w-full max-w-[min(96vw,1320px)] max-h-[90vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-ultrion-border flex items-start justify-between gap-4 shrink-0">
          <div>
            <p className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Company staff</p>
            <h3 className="text-lg font-semibold text-ultrion-text-primary mt-0.5">{company.company_name}</h3>
            <p className="text-xs text-ultrion-text-secondary mt-1 font-mono">{company.company_code}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setStaffCreateErrors({});
                setAddOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-ultrion-navy text-white text-xs font-bold hover:bg-ultrion-accent"
            >
              <Plus size={16} />
              Add staff
            </button>
            <button type="button" onClick={onClose} className="p-2 rounded-xl text-ultrion-text-muted hover:bg-ultrion-bg">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="p-4 border-b border-ultrion-border shrink-0">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email…"
              className="w-full h-10 pl-10 pr-3 rounded-xl border border-ultrion-border bg-ultrion-bg text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto min-h-0">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-ultrion-bg/80 backdrop-blur z-10">
              <tr>
                <th className="table-header">Name</th>
                <th className="table-header">Email</th>
                <th className="table-header">Role</th>
                <th className="table-header">Department</th>
                <th className="table-header">Status</th>
                <th className="table-header">Last login</th>
                <th className="table-header text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {usersQ.isLoading && (
                <tr>
                  <td colSpan={7} className="table-cell text-center text-ultrion-text-muted py-12">
                    <Loader2 className="inline animate-spin mr-2" size={16} />
                    Loading…
                  </td>
                </tr>
              )}
              {!usersQ.isLoading &&
                items.map((u) => (
                  <tr key={u.id} className="hover:bg-ultrion-accent/[0.02]">
                    <td className="table-cell font-semibold">{u.full_name}</td>
                    <td className="table-cell text-ultrion-text-secondary">{u.email}</td>
                    <td className="table-cell text-xs font-bold uppercase text-ultrion-text-muted">{formatRole(u.role)}</td>
                    <td className="table-cell text-ultrion-text-secondary">{u.department || '—'}</td>
                    <td className="table-cell">
                      <span
                        className={`text-[11px] font-bold px-2 py-1 rounded-md border ${
                          u.is_active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted'
                        }`}
                      >
                        {u.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="table-cell text-xs text-ultrion-text-secondary">
                      {u.last_login_at ? format(new Date(u.last_login_at), 'MMM d, yyyy HH:mm') : '—'}
                    </td>
                    <td className="table-cell text-right">
                      <div className="inline-flex items-center gap-0.5">
                        <button
                          type="button"
                          title="Edit"
                          onClick={() => setEditUser(u)}
                          className="p-2 rounded-lg text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5"
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          title="Reset password"
                          onClick={() => setResetFor(u)}
                          className="p-2 rounded-lg text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5"
                        >
                          <KeyRound size={16} />
                        </button>
                        <button
                          type="button"
                          title="Toggle status"
                          onClick={() => toggleM.mutate(u.id)}
                          className="p-2 rounded-lg text-ultrion-text-muted hover:text-amber-700 hover:bg-amber-50"
                        >
                          <Ban size={16} />
                        </button>
                        <button
                          type="button"
                          title="Remove"
                          onClick={() => {
                            if (confirm(`Remove ${u.email} from directory?`)) deleteM.mutate(u.id);
                          }}
                          className="p-2 rounded-lg text-ultrion-text-muted hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {!usersQ.isLoading && items.length === 0 && (
            <div className="p-10 text-center text-sm text-ultrion-text-muted">No staff match this search.</div>
          )}
        </div>
      </div>

      {addOpen && (
        <div className="fixed inset-0 z-[100] bg-ultrion-navy/40 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-ultrion-border shadow-xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h4 className="text-sm font-bold">Add staff member</h4>
              <button
                type="button"
                className="text-xs text-ultrion-text-muted"
                onClick={() => {
                  setStaffCreateErrors({});
                  setAddOpen(false);
                }}
              >
                Close
              </button>
            </div>
            <p className="text-[11px] text-ultrion-text-muted -mt-1">
              <span className="text-red-500 font-bold">*</span> Required fields must satisfy the limits shown below so the
              server accepts the request (avoids 422 validation errors).
            </p>
            <div className="space-y-3">
              <FormRow
                id="staff-create-full_name"
                label="Full name"
                required
                hint={STAFF_FIELD_HINTS.full_name}
                error={staffCreateErrors.full_name}
              >
                <input
                  id="staff-create-full_name"
                  required
                  value={createForm.full_name}
                  onChange={(e) => patchCreateField('full_name', e.target.value)}
                  aria-invalid={!!staffCreateErrors.full_name}
                  className={formInputClass(staffCreateErrors.full_name)}
                />
              </FormRow>
              <FormRow
                id="staff-create-email"
                label="Email"
                required
                hint={STAFF_FIELD_HINTS.email}
                error={staffCreateErrors.email}
              >
                <input
                  id="staff-create-email"
                  type="email"
                  required
                  autoComplete="off"
                  value={createForm.email}
                  onChange={(e) => patchCreateField('email', e.target.value)}
                  aria-invalid={!!staffCreateErrors.email}
                  className={formInputClass(staffCreateErrors.email)}
                />
              </FormRow>
              <FormRow
                id="staff-create-password"
                label="Password"
                required
                hint={STAFF_FIELD_HINTS.password}
                error={staffCreateErrors.password}
              >
                <input
                  id="staff-create-password"
                  type="password"
                  required
                  autoComplete="new-password"
                  value={createForm.password}
                  onChange={(e) => patchCreateField('password', e.target.value)}
                  aria-invalid={!!staffCreateErrors.password}
                  className={formInputClass(staffCreateErrors.password)}
                />
              </FormRow>
              <FormRow
                id="staff-create-role"
                label="Role"
                required
                hint={STAFF_FIELD_HINTS.role}
                error={staffCreateErrors.role}
              >
                <select
                  id="staff-create-role"
                  required
                  value={createForm.role}
                  onChange={(e) => patchCreateField('role', e.target.value)}
                  aria-invalid={!!staffCreateErrors.role}
                  className={formInputClass(staffCreateErrors.role)}
                >
                  {roleOptions.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </FormRow>
              <FormRow
                id="staff-create-department"
                label="Department"
                hint={STAFF_FIELD_HINTS.department}
                error={staffCreateErrors.department}
              >
                <StaffDepartmentSelect
                  id="staff-create-department"
                  companyId={company!.id}
                  value={createForm.department}
                  onChange={(v) => patchCreateField('department', v)}
                  aria-invalid={!!staffCreateErrors.department}
                  className={formInputClass(staffCreateErrors.department)}
                />
              </FormRow>
              <FormRow
                id="staff-create-designation"
                label="Designation"
                hint={STAFF_FIELD_HINTS.designation}
                error={staffCreateErrors.designation}
              >
                <input
                  id="staff-create-designation"
                  value={createForm.designation}
                  onChange={(e) => patchCreateField('designation', e.target.value)}
                  aria-invalid={!!staffCreateErrors.designation}
                  className={formInputClass(staffCreateErrors.designation)}
                />
              </FormRow>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className="px-4 py-2 text-xs font-bold text-ultrion-text-muted"
                onClick={() => {
                  setStaffCreateErrors({});
                  setAddOpen(false);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={createM.isPending}
                onClick={submitStaffCreate}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {resetFor && (
        <div className="fixed inset-0 z-[100] bg-ultrion-navy/40 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl border border-ultrion-border shadow-xl p-6 space-y-4">
            <h4 className="text-sm font-bold">Reset password</h4>
            <p className="text-xs text-ultrion-text-muted">{resetFor.email}</p>
            <FormRow
              id="staff-reset-password"
              label="New password"
              required
              hint="Required. 8–128 characters (same policy as new accounts)."
              error={resetPwdError}
            >
              <input
                id="staff-reset-password"
                type="password"
                required
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (resetPwdError) setResetPwdError('');
                }}
                aria-invalid={!!resetPwdError}
                className={formInputClass(resetPwdError)}
              />
            </FormRow>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="px-4 py-2 text-xs font-bold text-ultrion-text-muted"
                onClick={() => {
                  setResetFor(null);
                  setNewPassword('');
                  setResetPwdError('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetM.isPending}
                onClick={submitPasswordReset}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-50"
              >
                Update
              </button>
            </div>
          </div>
        </div>
      )}

      {editUser && (
        <EditStaffInline
          user={editUser}
          isSuperAdmin={isSuperAdmin}
          onClose={() => setEditUser(null)}
          onSave={(payload) => updateM.mutate({ id: editUser.id, payload })}
          isPending={updateM.isPending}
        />
      )}
    </div>
  );
}

function EditStaffInline({
  user,
  isSuperAdmin,
  onClose,
  onSave,
  isPending,
}: {
  user: AuthUser;
  isSuperAdmin: boolean;
  onClose: () => void;
  onSave: (p: UpdateUserPayload) => void;
  isPending: boolean;
}) {
  const [full_name, setFullName] = useState(user.full_name);
  const [role, setRole] = useState(user.role);
  const [department, setDepartment] = useState(user.department ?? '');
  const [designation, setDesignation] = useState(user.designation ?? '');
  const [errors, setErrors] = useState<Partial<Record<'full_name' | 'role' | 'department' | 'designation', string>>>(
    {},
  );

  const roleOptions = isSuperAdmin ? SUPER_ASSIGNABLE_ROLES.filter((r) => r.value !== 'super_admin') : ASSIGNABLE_ROLES;

  function trySave() {
    const e: Partial<Record<'full_name' | 'role' | 'department' | 'designation', string>> = {};
    const fn = full_name.trim();
    const dept = department.trim();
    const des = designation.trim();
    if (!fn) e.full_name = 'Full name is required.';
    else if (fn.length > 120) e.full_name = 'Use at most 120 characters.';
    if (!role?.trim()) e.role = 'Role is required.';
    if (dept.length > 120) e.department = 'Use at most 120 characters.';
    if (des.length > 120) e.designation = 'Use at most 120 characters.';
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    onSave({ full_name: fn, role, department: dept, designation: des });
  }

  return (
    <div className="fixed inset-0 z-[100] bg-ultrion-navy/40 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-2xl border border-ultrion-border shadow-xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
        <div className="flex justify-between items-center">
          <h4 className="text-sm font-bold">Edit staff</h4>
          <button type="button" className="text-xs text-ultrion-text-muted" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="text-[11px] text-ultrion-text-muted -mt-1">
          <span className="text-red-500 font-bold">*</span> Required fields. Optional fields still have a 120-character
          limit.
        </p>
        <FormRow
          id="staff-edit-full_name"
          label="Full name"
          required
          hint={STAFF_FIELD_HINTS.full_name}
          error={errors.full_name}
        >
          <input
            id="staff-edit-full_name"
            required
            value={full_name}
            onChange={(e) => {
              setFullName(e.target.value);
              setErrors((x) => {
                if (!x.full_name) return x;
                const rest = { ...x };
                delete rest.full_name;
                return rest;
              });
            }}
            aria-invalid={!!errors.full_name}
            className={formInputClass(errors.full_name)}
          />
        </FormRow>
        <FormRow id="staff-edit-role" label="Role" required hint={STAFF_FIELD_HINTS.role} error={errors.role}>
          <select
            id="staff-edit-role"
            required
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setErrors((x) => {
                if (!x.role) return x;
                const rest = { ...x };
                delete rest.role;
                return rest;
              });
            }}
            aria-invalid={!!errors.role}
            className={formInputClass(errors.role)}
          >
            {roleOptions.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </FormRow>
        <FormRow
          id="staff-edit-department"
          label="Department"
          hint={STAFF_FIELD_HINTS.department}
          error={errors.department}
        >
          {user.company_id ? (
            <StaffDepartmentSelect
              id="staff-edit-department"
              companyId={user.company_id}
              value={department}
              onChange={(v) => {
                setDepartment(v);
                setErrors((x) => {
                  if (!x.department) return x;
                  const rest = { ...x };
                  delete rest.department;
                  return rest;
                });
              }}
              aria-invalid={!!errors.department}
              className={formInputClass(errors.department)}
            />
          ) : (
            <input
              id="staff-edit-department"
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value);
                setErrors((x) => {
                  if (!x.department) return x;
                  const rest = { ...x };
                  delete rest.department;
                  return rest;
                });
              }}
              aria-invalid={!!errors.department}
              className={formInputClass(errors.department)}
            />
          )}
        </FormRow>
        <FormRow
          id="staff-edit-designation"
          label="Designation"
          hint={STAFF_FIELD_HINTS.designation}
          error={errors.designation}
        >
          <input
            id="staff-edit-designation"
            value={designation}
            onChange={(e) => {
              setDesignation(e.target.value);
              setErrors((x) => {
                if (!x.designation) return x;
                const rest = { ...x };
                delete rest.designation;
                return rest;
              });
            }}
            aria-invalid={!!errors.designation}
            className={formInputClass(errors.designation)}
          />
        </FormRow>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="px-4 py-2 text-xs font-bold text-ultrion-text-muted" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={trySave}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
