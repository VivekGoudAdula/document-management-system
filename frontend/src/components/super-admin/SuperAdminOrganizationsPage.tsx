import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Building2, Loader2, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  superAdminService,
  type OrganizationCreatePayload,
} from '../../services/superAdminService';
import { extractApiError } from '../../lib/axios';
import { dmsAdminControlClass, FormRow } from '../forms/AdminFormFields';
import TableRowActions from '../common/TableRowActions';
import { companyService, type CompanyRow } from '../../services/companyService';

type OrgFormErrors = Partial<Record<keyof OrganizationCreatePayload, string>>;

export default function SuperAdminOrganizationsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [formErrors, setFormErrors] = useState<OrgFormErrors>({});
  const [editOrg, setEditOrg] = useState<CompanyRow | null>(null);
  const [editForm, setEditForm] = useState({ company_name: '', company_domain: '' });
  const [form, setForm] = useState<OrganizationCreatePayload>({
    company_name: '',
    company_domain: '',
    company_code: '',
    admin_full_name: '',
    admin_email: '',
    admin_password: '',
  });

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const listQ = useQuery({
    queryKey: ['super-admin', 'organizations', debounced],
    queryFn: () => superAdminService.listOrganizations(debounced || undefined),
  });

  function validateForm(): boolean {
    const next: OrgFormErrors = {};
    if (!form.company_name.trim()) next.company_name = 'Company name is required.';
    if (!form.company_domain.trim()) next.company_domain = 'Company domain is required.';
    if (!form.admin_full_name.trim()) next.admin_full_name = 'Administrator name is required.';
    if (!form.admin_email.trim()) next.admin_email = 'Administrator email is required.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.admin_email.trim())) {
      next.admin_email = 'Enter a valid email address.';
    }
    if (!form.admin_password || form.admin_password.length < 8) {
      next.admin_password = 'Password is required (minimum 8 characters).';
    }
    setFormErrors(next);
    return Object.keys(next).length === 0;
  }

  const createM = useMutation({
    mutationFn: () => superAdminService.createOrganization(form),
    onSuccess: () => {
      toast.success('Organization onboarded with company admin');
      setOpen(false);
      setFormErrors({});
      setForm({
        company_name: '',
        company_domain: '',
        company_code: '',
        admin_full_name: '',
        admin_email: '',
        admin_password: '',
      });
      qc.invalidateQueries({ queryKey: ['super-admin', 'organizations'] });
    },
    onError: (e) => toast.error(extractApiError(e)),
  });

  const items = (listQ.data ?? []) as CompanyRow[];

  const toggleOrgM = useMutation({
    mutationFn: (id: string) => superAdminService.toggleOrganizationActive(id),
    onSuccess: () => {
      toast.success('Organization status updated');
      qc.invalidateQueries({ queryKey: ['super-admin', 'organizations'] });
    },
    onError: (e) => toast.error(extractApiError(e)),
  });

  const updateOrgM = useMutation({
    mutationFn: () =>
      superAdminService.updateOrganization(editOrg!.id, {
        company_name: editForm.company_name.trim(),
        company_domain: editForm.company_domain.trim(),
      }),
    onSuccess: () => {
      toast.success('Organization updated');
      setEditOrg(null);
      qc.invalidateQueries({ queryKey: ['super-admin', 'organizations'] });
    },
    onError: (e) => toast.error(extractApiError(e)),
  });

  return (
    <div className="w-full min-w-0 space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 sm:items-end">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">Tenants</p>
          <h1 className="text-2xl font-bold text-ultrion-text">Organizations</h1>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-ultrion-navy px-4 py-2 text-sm font-bold text-white"
        >
          <Plus size={16} /> Create organization
        </button>
      </header>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={16} />
        <input
          className={`${dmsAdminControlClass} pl-9`}
          placeholder="Search organizations…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {listQ.isLoading ? (
        <div className="flex gap-2 text-ultrion-text-muted">
          <Loader2 className="animate-spin" size={18} /> Loading…
        </div>
      ) : (
        <div className="enterprise-card min-w-0 max-w-full overflow-hidden p-0">
          <div className="table-scroll">
            <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-ultrion-bg border-b border-ultrion-border text-left text-xs uppercase tracking-wide text-ultrion-text-muted">
              <tr>
                <th className="table-header">Company</th>
                <th className="table-header">Domain</th>
                <th className="table-header">Code</th>
                <th className="table-header">Users</th>
                <th className="table-header">Created</th>
                <th className="table-header sticky right-0 z-10 bg-ultrion-bg text-right shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.08)]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id} className="hover:bg-ultrion-accent/[0.02]">
                  <td className="table-cell font-medium">{row.company_name}</td>
                  <td className="table-cell max-w-[200px] truncate" title={row.company_domain || undefined}>
                    {row.company_domain || '—'}
                  </td>
                  <td className="table-cell font-mono text-xs">{row.company_code}</td>
                  <td className="table-cell tabular-nums">{row.employee_count ?? 0}</td>
                  <td className="table-cell text-ultrion-text-secondary">
                    {row.created_at ? format(new Date(row.created_at), 'dd MMM yyyy') : '—'}
                  </td>
                  <td className="table-cell sticky right-0 z-10 bg-white text-right shadow-[-8px_0_12px_-8px_rgba(0,0,0,0.06)]">
                    <TableRowActions
                      onEdit={() => {
                        setEditOrg(row);
                        setEditForm({
                          company_name: row.company_name,
                          company_domain: row.company_domain || '',
                        });
                      }}
                      onDelete={() => {
                        const msg = row.is_active
                          ? `Deactivate "${row.company_name}"? Users in this tenant may lose access.`
                          : `Re-activate "${row.company_name}"?`;
                        if (window.confirm(msg)) toggleOrgM.mutate(row.id);
                      }}
                      deleteLabel={row.is_active ? 'Deactivate' : 'Activate'}
                    />
                  </td>
                </tr>
              ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editOrg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ultrion-navy/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-ultrion-border bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-ultrion-text-primary">Edit organization</h3>
            <p className="mt-1 text-sm text-ultrion-text-muted">{editOrg.company_code}</p>
            <div className="mt-5 space-y-4">
              <FormRow id="edit-org-name" label="Company name" required>
                <input
                  id="edit-org-name"
                  className={dmsAdminControlClass}
                  value={editForm.company_name}
                  onChange={(e) => setEditForm((s) => ({ ...s, company_name: e.target.value }))}
                />
              </FormRow>
              <FormRow id="edit-org-domain" label="Company domain">
                <input
                  id="edit-org-domain"
                  className={dmsAdminControlClass}
                  value={editForm.company_domain}
                  onChange={(e) => setEditForm((s) => ({ ...s, company_domain: e.target.value }))}
                />
              </FormRow>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="rounded-xl px-4 py-2 text-sm font-bold" onClick={() => setEditOrg(null)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={updateOrgM.isPending || !editForm.company_name.trim()}
                onClick={() => updateOrgM.mutate()}
                className="rounded-xl bg-ultrion-navy px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                {updateOrgM.isPending ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ultrion-navy/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-org-title"
        >
          <div className="flex max-h-[min(90vh,720px)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-ultrion-border bg-white shadow-2xl">
            <div className="border-b border-ultrion-border px-6 py-5">
              <h2 id="create-org-title" className="flex items-center gap-2 text-lg font-bold text-ultrion-text-primary">
                <Building2 size={20} className="text-ultrion-accent" /> Create organization
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ultrion-text-secondary">
                Creates the tenant and a company administrator account. Fields marked with{' '}
                <span className="font-bold text-red-500">*</span> are required.
              </p>
            </div>
            <form
              className="flex-1 overflow-y-auto px-6 py-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (validateForm()) createM.mutate();
              }}
            >
            <div className="space-y-5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">Organization</p>
              <FormRow id="org-company-name" label="Company name" required error={formErrors.company_name} hint="Legal or display name for the tenant.">
                <input
                  id="org-company-name"
                  type="text"
                  className={dmsAdminControlClass}
                  value={form.company_name}
                  onChange={(e) => {
                    setForm((s) => ({ ...s, company_name: e.target.value }));
                    if (formErrors.company_name) setFormErrors((er) => ({ ...er, company_name: undefined }));
                  }}
                />
              </FormRow>
              <FormRow id="org-company-domain" label="Company domain" required error={formErrors.company_domain} hint="Primary email domain (e.g. abcfinance.com).">
                <input
                  id="org-company-domain"
                  type="text"
                  className={dmsAdminControlClass}
                  placeholder="abcfinance.com"
                  value={form.company_domain}
                  onChange={(e) => {
                    setForm((s) => ({ ...s, company_domain: e.target.value }));
                    if (formErrors.company_domain) setFormErrors((er) => ({ ...er, company_domain: undefined }));
                  }}
                />
              </FormRow>
              <div className="border-t border-ultrion-border pt-5">
                <p className="mb-5 text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">
                  Company administrator
                </p>
                <div className="space-y-5">
              <FormRow id="org-admin-name" label="Administrator full name" required error={formErrors.admin_full_name}>
                <input
                  id="org-admin-name"
                  type="text"
                  className={dmsAdminControlClass}
                  placeholder="Jane Smith"
                  value={form.admin_full_name}
                  onChange={(e) => {
                    setForm((s) => ({ ...s, admin_full_name: e.target.value }));
                    if (formErrors.admin_full_name) setFormErrors((er) => ({ ...er, admin_full_name: undefined }));
                  }}
                />
              </FormRow>
              <FormRow id="org-admin-email" label="Administrator email" required error={formErrors.admin_email} hint="Used as the company admin login.">
                <input
                  id="org-admin-email"
                  type="email"
                  className={dmsAdminControlClass}
                  placeholder="admin@abcfinance.com"
                  value={form.admin_email}
                  onChange={(e) => {
                    setForm((s) => ({ ...s, admin_email: e.target.value }));
                    if (formErrors.admin_email) setFormErrors((er) => ({ ...er, admin_email: undefined }));
                  }}
                />
              </FormRow>
              <FormRow id="org-admin-password" label="Temporary password" required error={formErrors.admin_password} hint="Minimum 8 characters.">
                <input
                  id="org-admin-password"
                  type="password"
                  className={dmsAdminControlClass}
                  placeholder="••••••••"
                  value={form.admin_password}
                  onChange={(e) => {
                    setForm((s) => ({ ...s, admin_password: e.target.value }));
                    if (formErrors.admin_password) setFormErrors((er) => ({ ...er, admin_password: undefined }));
                  }}
                />
              </FormRow>
                </div>
              </div>
            </div>
            </form>
            <div className="flex justify-end gap-3 border-t border-ultrion-border bg-ultrion-bg/40 px-6 py-4">
              <button
                type="button"
                className="rounded-xl px-4 py-2.5 text-sm font-bold text-ultrion-text-muted hover:bg-ultrion-bg"
                onClick={() => {
                  setOpen(false);
                  setFormErrors({});
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={createM.isPending}
                onClick={() => {
                  if (validateForm()) createM.mutate();
                }}
                className="rounded-xl bg-ultrion-navy px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-ultrion-accent disabled:opacity-50"
              >
                {createM.isPending ? 'Creating…' : 'Create organization'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
