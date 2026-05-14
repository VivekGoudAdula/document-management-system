import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { dmsConfigService, type DepartmentRow } from '../../services/dmsConfigService';
import { companyService } from '../../services/companyService';
import { extractApiError } from '../../lib/axios';
import { cn } from '../../lib/utils';
import { FormRow, dmsAdminControlClass } from '../forms/AdminFormFields';

export default function AdminDepartmentsPage() {
  const qc = useQueryClient();
  const [companyId, setCompanyId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const companiesQ = useQuery({ queryKey: ['companies'], queryFn: () => companyService.list() });
  const listQ = useQuery({
    queryKey: ['dms', 'departments', companyId],
    queryFn: async () => (await dmsConfigService.departments({ company_id: companyId || undefined })).data,
    enabled: Boolean(companyId),
  });

  const createM = useMutation({
    mutationFn: () => dmsConfigService.createDepartment({ company_id: companyId, name, description }),
    onSuccess: async () => {
      toast.success('Department created');
      setName('');
      setDescription('');
      await qc.invalidateQueries({ queryKey: ['dms', 'departments'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Failed')),
  });

  const toggleM = useMutation({
    mutationFn: (row: DepartmentRow) => dmsConfigService.updateDepartment(row.id, { is_active: !row.is_active }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['dms', 'departments'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  return (
    <div className="space-y-8 p-8">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Departments</h2>
        <p className="mt-1 text-sm text-ultrion-text-secondary">Create and manage departments for each organization.</p>
      </div>

      <div className="enterprise-card p-6 md:p-8">
        <div className="mb-6 border-b border-ultrion-border pb-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ultrion-text-muted">Configuration</p>
          <p className="mt-1 text-sm font-semibold text-ultrion-text-primary">New department</p>
        </div>

        <div className="grid max-w-4xl gap-6 md:grid-cols-2">
          <FormRow id="dept-company" label="Organization" required hint="Departments are scoped to one company.">
            <div className="relative">
              <select
                id="dept-company"
                className={cn(dmsAdminControlClass, 'appearance-none pr-10')}
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
              >
                <option value="">Select organization…</option>
                {(companiesQ.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted">▾</span>
            </div>
          </FormRow>

          <div className="hidden md:block" aria-hidden />

          <FormRow id="dept-name" label="Department name" required hint="Shown in filters and document routing.">
            <input
              id="dept-name"
              className={dmsAdminControlClass}
              placeholder="e.g. Finance"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </FormRow>

          <FormRow id="dept-desc" label="Description" hint="Optional — visible to admins only.">
            <input
              id="dept-desc"
              className={dmsAdminControlClass}
              placeholder="Short label or notes"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormRow>
        </div>

        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-ultrion-border pt-6 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={!companyId || !name.trim() || createM.isPending}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-ultrion-navy px-6 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-ultrion-navy/90 disabled:opacity-40"
            onClick={() => createM.mutate()}
          >
            {createM.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Create department
          </button>
        </div>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-ultrion-border bg-ultrion-bg/40 px-6 py-3">
          <span className="text-xs font-bold uppercase tracking-widest text-ultrion-text-muted">Directory</span>
          {listQ.isLoading ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-ultrion-text-muted">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Loading
            </span>
          ) : null}
        </div>
        {listQ.isError ? (
          <div className="px-6 py-8 text-center text-sm text-red-600">{extractApiError(listQ.error, 'Could not load departments.')}</div>
        ) : (
          (listQ.data?.items ?? []).map((d) => (
            <div key={d.id} className="flex items-center justify-between gap-4 border-b border-ultrion-border px-6 py-4 last:border-b-0">
              <div className="min-w-0">
                <p className="font-semibold text-ultrion-text-primary">{d.name}</p>
                <p className="mt-1 text-xs text-ultrion-text-muted">{d.description || '—'}</p>
              </div>
              <button
                type="button"
                className="shrink-0 rounded-lg border border-ultrion-border bg-white px-3 py-2 text-xs font-bold uppercase tracking-wider text-ultrion-text-muted transition-colors hover:border-ultrion-accent/30 hover:text-ultrion-text-primary"
                onClick={() => toggleM.mutate(d)}
              >
                {d.is_active ? 'Disable' : 'Enable'}
              </button>
            </div>
          ))
        )}
        {companyId && !listQ.isLoading && !listQ.isError && (listQ.data?.items ?? []).length === 0 ? (
          <div className="p-8 text-center text-sm text-ultrion-text-muted">No departments yet.</div>
        ) : null}
      </div>
    </div>
  );
}
