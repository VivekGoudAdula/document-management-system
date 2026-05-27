import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { adminService, type AdminUserRow } from '../../services/adminService';
import { superAdminService } from '../../services/superAdminService';
import { ROLE_LABELS } from '../../lib/roles';
import { extractApiError } from '../../lib/axios';
import { dmsAdminControlClass, FormRow } from '../forms/AdminFormFields';
import TableRowActions from '../common/TableRowActions';

type CompanyAdminRow = AdminUserRow & { company_name?: string };

export default function SuperAdminCompanyAdminsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [editUser, setEditUser] = useState<CompanyAdminRow | null>(null);
  const [editName, setEditName] = useState('');

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading } = useQuery({
    queryKey: ['super-admin', 'company-admins', debounced],
    queryFn: async () => {
      const raw = await superAdminService.listCompanyAdmins(debounced || undefined);
      return raw.map(
        (u): CompanyAdminRow => ({
          id: String(u.id),
          full_name: String(u.full_name),
          email: String(u.email),
          role: String(u.role),
          company_id: (u.company_id as string) ?? null,
          company_name: String(u.company_name || ''),
          is_active: u.is_active !== false,
          created_at: u.created_at as string | undefined,
        }),
      );
    },
  });

  const toggleM = useMutation({
    mutationFn: (id: string) => adminService.toggleUserStatus(id),
    onSuccess: () => {
      toast.success('Administrator status updated');
      qc.invalidateQueries({ queryKey: ['super-admin', 'company-admins'] });
    },
    onError: (e) => toast.error(extractApiError(e)),
  });

  const updateM = useMutation({
    mutationFn: () => adminService.updateUser(editUser!.id, { full_name: editName.trim() }),
    onSuccess: () => {
      toast.success('Administrator updated');
      setEditUser(null);
      qc.invalidateQueries({ queryKey: ['super-admin', 'company-admins'] });
    },
    onError: (e) => toast.error(extractApiError(e)),
  });

  const items = data ?? [];

  return (
    <div className="w-full min-w-0 space-y-6">
      <header>
        <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">Governance</p>
        <h1 className="text-2xl font-bold text-ultrion-text">Company administrators</h1>
      </header>
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={16} />
        <input
          className={`${dmsAdminControlClass} pl-9`}
          placeholder="Search admins…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {isLoading ? (
        <div className="flex gap-2 text-ultrion-text-muted">
          <Loader2 className="animate-spin" size={18} /> Loading…
        </div>
      ) : (
        <div className="enterprise-card min-w-0 max-w-full overflow-hidden p-0">
          <div className="table-scroll">
            <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-ultrion-bg border-b border-ultrion-border text-left text-xs uppercase tracking-wide text-ultrion-text-muted">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id} className="border-t border-ultrion-border hover:bg-ultrion-bg/40">
                  <td className="px-4 py-3 font-medium">{u.full_name}</td>
                  <td className="px-4 py-3">{u.email}</td>
                  <td className="px-4 py-3">{u.company_name || '—'}</td>
                  <td className="px-4 py-3">{ROLE_LABELS[u.role] || u.role}</td>
                  <td className="px-4 py-3">
                    <TableRowActions
                      onEdit={() => {
                        setEditUser(u);
                        setEditName(u.full_name);
                      }}
                      onDelete={() => {
                        const msg = u.is_active
                          ? `Deactivate company admin "${u.email}"?`
                          : `Re-activate "${u.email}"?`;
                        if (window.confirm(msg)) toggleM.mutate(u.id);
                      }}
                      deleteLabel={u.is_active ? 'Deactivate' : 'Activate'}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ultrion-navy/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-ultrion-border bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold">Edit company administrator</h3>
            <p className="mt-1 text-sm text-ultrion-text-muted">{editUser.email}</p>
            <div className="mt-4">
              <FormRow id="edit-admin-name" label="Full name" required>
                <input
                  id="edit-admin-name"
                  className={dmsAdminControlClass}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </FormRow>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="text-sm font-bold" onClick={() => setEditUser(null)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={updateM.isPending || !editName.trim()}
                onClick={() => updateM.mutate()}
                className="rounded-xl bg-ultrion-navy px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
