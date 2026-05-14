import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { dmsConfigService } from '../../services/dmsConfigService';
import { companyService } from '../../services/companyService';
import { extractApiError } from '../../lib/axios';
import { cn } from '../../lib/utils';
import { FormRow, dmsAdminControlClass } from '../forms/AdminFormFields';

export default function AdminCategoriesPage() {
  const qc = useQueryClient();
  const [companyId, setCompanyId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const companiesQ = useQuery({ queryKey: ['companies'], queryFn: () => companyService.list() });
  const departmentsQ = useQuery({
    queryKey: ['dms', 'departments', companyId],
    queryFn: async () => (await dmsConfigService.departments({ company_id: companyId })).data,
    enabled: Boolean(companyId),
  });
  const listQ = useQuery({
    queryKey: ['dms', 'categories', companyId, departmentId],
    queryFn: async () => (await dmsConfigService.categories({ company_id: companyId, department_id: departmentId })).data,
    enabled: Boolean(companyId && departmentId),
  });

  const createM = useMutation({
    mutationFn: () => dmsConfigService.createCategory({ company_id: companyId, department_id: departmentId, name, description }),
    onSuccess: async () => {
      toast.success('Category created');
      setName('');
      setDescription('');
      await qc.invalidateQueries({ queryKey: ['dms', 'categories'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Failed')),
  });

  const selectWrap = (child: React.ReactNode) => (
    <div className="relative">
      {child}
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted">▾</span>
    </div>
  );

  return (
    <div className="space-y-8 p-8">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Document categories</h2>
        <p className="mt-1 text-sm text-ultrion-text-secondary">Structure content under each department.</p>
      </div>

      <div className="enterprise-card p-6 md:p-8">
        <div className="mb-6 border-b border-ultrion-border pb-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ultrion-text-muted">Configuration</p>
          <p className="mt-1 text-sm font-semibold text-ultrion-text-primary">New category</p>
        </div>

        <div className="grid max-w-4xl gap-6 md:grid-cols-2">
          <FormRow id="cat-company" label="Organization" required>
            {selectWrap(
              <select
                id="cat-company"
                className={cn(dmsAdminControlClass, 'appearance-none pr-10')}
                value={companyId}
                onChange={(e) => {
                  setCompanyId(e.target.value);
                  setDepartmentId('');
                }}
              >
                <option value="">Select organization…</option>
                {(companiesQ.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>,
            )}
          </FormRow>

          <FormRow id="cat-dept" label="Department" required hint="Categories belong to one department.">
            {selectWrap(
              <select
                id="cat-dept"
                className={cn(dmsAdminControlClass, 'appearance-none pr-10')}
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                disabled={!companyId}
              >
                <option value="">Select department…</option>
                {(departmentsQ.data?.items ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>,
            )}
          </FormRow>

          <FormRow id="cat-name" label="Category name" required hint="Used when classifying uploads and types.">
            <input
              id="cat-name"
              className={dmsAdminControlClass}
              placeholder="e.g. Purchase agreements"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </FormRow>

          <FormRow id="cat-desc" label="Description" hint="Optional.">
            <input
              id="cat-desc"
              className={dmsAdminControlClass}
              placeholder="Short notes"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormRow>
        </div>

        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-ultrion-border pt-6 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={!companyId || !departmentId || !name.trim() || createM.isPending}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-ultrion-navy px-6 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-ultrion-navy/90 disabled:opacity-40"
            onClick={() => createM.mutate()}
          >
            {createM.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Create category
          </button>
        </div>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-ultrion-border bg-ultrion-bg/40 px-6 py-3">
          <span className="text-xs font-bold uppercase tracking-widest text-ultrion-text-muted">Categories in department</span>
          {listQ.isLoading ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-ultrion-text-muted">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Loading
            </span>
          ) : null}
        </div>
        {listQ.isError ? (
          <div className="px-6 py-8 text-center text-sm text-red-600">{extractApiError(listQ.error, 'Could not load categories.')}</div>
        ) : !companyId || !departmentId ? (
          <div className="p-8 text-center text-sm text-ultrion-text-muted">Select an organization and department to see categories.</div>
        ) : (
          (listQ.data?.items ?? []).map((c) => (
            <div key={c.id} className="border-b border-ultrion-border px-6 py-4 last:border-b-0">
              <p className="font-semibold text-ultrion-text-primary">{c.name}</p>
              <p className="mt-1 text-xs text-ultrion-text-muted">{c.description || '—'}</p>
            </div>
          ))
        )}
        {companyId && departmentId && !listQ.isLoading && !listQ.isError && (listQ.data?.items ?? []).length === 0 ? (
          <div className="p-8 text-center text-sm text-ultrion-text-muted">No categories yet for this department.</div>
        ) : null}
      </div>
    </div>
  );
}
