import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Building2, Loader2, Plus, Search, Users } from 'lucide-react';
import TableRowActions from '../common/TableRowActions';
import { toast } from 'sonner';
import { useAuthStore } from '../../store/authStore';
import { isSuperAdmin, normalizePortalRole } from '../../lib/roles';
import { companyService, type CompanyRow, type CreateCompanyPayload, type UpdateCompanyPayload } from '../../services/companyService';
import { extractApiError } from '../../lib/axios';
import { COMPANY_FIELD_HINTS, FormRow, formInputClass } from '../forms/AdminFormFields';
import CompanyStaffModal from './CompanyStaffModal';

type CompanyFormField = keyof CreateCompanyPayload;

export default function AdminCompaniesPage() {
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.user);
  const isSuper = isSuperAdmin(me?.role);
  const isAdmin = isSuper || normalizePortalRole(me?.role) === 'company_admin';

  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [staffCompany, setStaffCompany] = useState<CompanyRow | null>(null);
  const [editCompany, setEditCompany] = useState<CompanyRow | null>(null);
  const [editForm, setEditForm] = useState<UpdateCompanyPayload>({});
  const [form, setForm] = useState<CreateCompanyPayload>({
    company_name: '',
    company_code: '',
  });
  const [companyFormErrors, setCompanyFormErrors] = useState<Partial<Record<CompanyFormField, string>>>({});

  const companyFieldLabels: Record<CompanyFormField, string> = {
    company_name: 'Company name',
    company_code: 'Company code',
  };

  function validateCompanyForm(): boolean {
    const next: Partial<Record<CompanyFormField, string>> = {};
    const name = form.company_name.trim();
    const code = form.company_code.trim();
    if (!name) next.company_name = 'Company name is required.';
    else if (name.length > 200) next.company_name = 'Use at most 200 characters.';
    if (!code) next.company_code = 'Company code is required.';
    else if (code.length > 32) next.company_code = 'Use at most 32 characters.';
    setCompanyFormErrors(next);
    return Object.keys(next).length === 0;
  }

  function patchForm<K extends CompanyFormField>(field: K, value: string) {
    setForm((s) => ({ ...s, [field]: value }));
    setCompanyFormErrors((e) => {
      if (e[field] == null) return e;
      const rest = { ...e };
      delete rest[field];
      return rest;
    });
  }

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const listQ = useQuery({
    queryKey: ['admin', 'companies', debounced],
    queryFn: () => companyService.list(debounced || undefined),
  });

  const createM = useMutation({
    mutationFn: () =>
      companyService.create({
        company_name: form.company_name.trim(),
        company_code: form.company_code.trim(),
      }),
    onSuccess: async () => {
      toast.success('Company created');
      setOpen(false);
      setCompanyFormErrors({});
      setForm({ company_name: '', company_code: '' });
      await qc.invalidateQueries({ queryKey: ['admin', 'companies'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Could not create company')),
  });

  const toggleM = useMutation({
    mutationFn: (id: string) => companyService.toggleActive(id),
    onSuccess: async () => {
      toast.success('Company status updated');
      await qc.invalidateQueries({ queryKey: ['admin', 'companies'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const updateM = useMutation({
    mutationFn: () =>
      companyService.update(editCompany!.id, {
        company_name: editForm.company_name?.trim(),
        company_domain: editForm.company_domain?.trim(),
      }),
    onSuccess: async () => {
      toast.success('Company updated');
      setEditCompany(null);
      await qc.invalidateQueries({ queryKey: ['admin', 'companies'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const items = listQ.data?.items ?? [];
  const colCount = 6;

  return (
    <div className="p-8 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Companies</h2>
          <p className="text-sm text-ultrion-text-secondary mt-1">
            Register organizations and manage on-site staff from each company row.
          </p>
        </div>
        {isSuper && (
          <button
            type="button"
            onClick={() => {
              setCompanyFormErrors({});
              setForm({ company_name: '', company_code: '' });
              setOpen(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-ultrion-navy text-white text-sm font-bold hover:bg-ultrion-accent transition-colors"
          >
            <Plus size={18} />
            New company
          </button>
        )}
      </div>

      <div className="enterprise-card p-4 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or code…"
            className="w-full h-10 pl-10 pr-3 rounded-xl border border-ultrion-border bg-ultrion-bg text-sm outline-none focus:border-ultrion-accent"
          />
        </div>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[960px]">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header">Company</th>
                <th className="table-header">Code</th>
                <th className="table-header">Employees</th>
                <th className="table-header">Created</th>
                <th className="table-header text-center">Staff</th>
                <th className="table-header text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {listQ.isLoading && (
                <tr>
                  <td colSpan={colCount} className="table-cell text-center text-sm text-ultrion-text-muted py-10">
                    <Loader2 className="inline animate-spin mr-2" size={16} />
                    Loading directory…
                  </td>
                </tr>
              )}
              {!listQ.isLoading &&
                items.map((c: CompanyRow) => (
                  <tr key={c.id} className="hover:bg-ultrion-accent/[0.02]">
                    <td className="table-cell">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-text-muted">
                          <Building2 size={16} />
                        </div>
                        <span className="font-semibold text-sm">{c.company_name}</span>
                      </div>
                    </td>
                    <td className="table-cell font-mono text-xs text-ultrion-accent">{c.company_code}</td>
                    <td className="table-cell text-sm tabular-nums">{c.employee_count ?? 0}</td>
                    <td className="table-cell text-xs text-ultrion-text-secondary">
                      {c.created_at ? format(new Date(c.created_at), 'MMM d, yyyy') : '—'}
                    </td>
                    <td className="table-cell text-center">
                      <button
                        type="button"
                        onClick={() => setStaffCompany(c)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-ultrion-border bg-white text-xs font-bold text-ultrion-text-primary hover:border-ultrion-accent hover:text-ultrion-accent transition-colors"
                      >
                        <Users size={14} />
                        Staff
                      </button>
                    </td>
                    <td className="table-cell text-right">
                      <TableRowActions
                        onEdit={() => {
                          setEditCompany(c);
                          setEditForm({
                            company_name: c.company_name,
                            company_domain: c.company_domain || '',
                          });
                        }}
                        onDelete={() => {
                          const msg = c.is_active
                            ? `Deactivate "${c.company_name}"?`
                            : `Re-activate "${c.company_name}"?`;
                          if (window.confirm(msg)) toggleM.mutate(c.id);
                        }}
                        deleteLabel={c.is_active ? 'Deactivate' : 'Activate'}
                        disableDelete={!isSuper}
                      />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!listQ.isLoading && items.length === 0 && (
          <div className="p-10 text-center text-sm text-ultrion-text-muted">No companies match your search.</div>
        )}
      </div>

      <CompanyStaffModal
        company={staffCompany}
        isOpen={!!staffCompany}
        onClose={() => setStaffCompany(null)}
        isSuperAdmin={isSuper}
      />

      {editCompany && (
        <div className="fixed inset-0 z-[80] bg-ultrion-navy/50 flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-ultrion-border flex items-center justify-between">
              <h3 className="text-sm font-bold">Edit company</h3>
              <button type="button" className="text-xs font-bold text-ultrion-text-muted" onClick={() => setEditCompany(null)}>
                Close
              </button>
            </div>
            <div className="p-6 space-y-4">
              <FormRow id="edit-co-name" label="Company name" required>
                <input
                  id="edit-co-name"
                  className={formInputClass()}
                  value={editForm.company_name ?? ''}
                  onChange={(e) => setEditForm((s) => ({ ...s, company_name: e.target.value }))}
                />
              </FormRow>
              <FormRow id="edit-co-domain" label="Domain" hint="Optional tenant domain.">
                <input
                  id="edit-co-domain"
                  className={formInputClass()}
                  value={editForm.company_domain ?? ''}
                  onChange={(e) => setEditForm((s) => ({ ...s, company_domain: e.target.value }))}
                />
              </FormRow>
            </div>
            <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex justify-end gap-2">
              <button type="button" onClick={() => setEditCompany(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-ultrion-text-muted">
                Cancel
              </button>
              <button
                type="button"
                disabled={updateM.isPending || !editForm.company_name?.trim()}
                onClick={() => updateM.mutate()}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {open && isSuper && (
        <div className="fixed inset-0 z-[80] bg-ultrion-navy/50 flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-ultrion-border flex items-center justify-between">
              <h3 className="text-sm font-bold">Create company</h3>
              <button
                type="button"
                className="text-xs font-bold text-ultrion-text-muted"
                onClick={() => {
                  setOpen(false);
                  setCompanyFormErrors({});
                }}
              >
                Close
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-[11px] text-ultrion-text-muted -mt-1 mb-2">
                Fields marked with <span className="text-red-500 font-bold">*</span> are required and must match server
                limits shown under each field.
              </p>
              {(['company_name', 'company_code'] as const).map((field) => (
                <React.Fragment key={field}>
                  <FormRow
                    id={`company-create-${field}`}
                    label={companyFieldLabels[field]}
                    required
                    hint={COMPANY_FIELD_HINTS[field]}
                    error={companyFormErrors[field]}
                  >
                    <input
                      id={`company-create-${field}`}
                      required
                      value={form[field]}
                      onChange={(e) => patchForm(field, e.target.value)}
                      aria-invalid={!!companyFormErrors[field]}
                      className={formInputClass(companyFormErrors[field])}
                    />
                  </FormRow>
                </React.Fragment>
              ))}
            </div>
            <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setCompanyFormErrors({});
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-ultrion-text-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={createM.isPending}
                onClick={() => {
                  if (!validateCompanyForm()) return;
                  createM.mutate();
                }}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
