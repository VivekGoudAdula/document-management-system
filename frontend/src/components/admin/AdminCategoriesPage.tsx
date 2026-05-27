import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { dmsConfigService, type CategoryRow } from '../../services/dmsConfigService';
import TableRowActions from '../common/TableRowActions';
import { extractApiError } from '../../lib/axios';
import { cn } from '../../lib/utils';
import { FormRow, dmsAdminControlClass } from '../forms/AdminFormFields';
import { useAuthStore } from '../../store/authStore';
import { EMPLOYEE_CATEGORIES_QUERY_KEY } from '../portals/EmployeeSidebar';

export default function AdminCategoriesPage() {
  const qc = useQueryClient();
  const companyId = useAuthStore((s) => s.user?.company_id?.trim() ?? '');
  const [departmentId, setDepartmentId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [editRow, setEditRow] = useState<CategoryRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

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
    mutationFn: () => dmsConfigService.createCategory({ department_id: departmentId, name, description }),
    onSuccess: async () => {
      toast.success('Category created');
      setName('');
      setDescription('');
      await qc.invalidateQueries({ queryKey: ['dms', 'categories'] });
      await qc.invalidateQueries({ queryKey: [EMPLOYEE_CATEGORIES_QUERY_KEY] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Failed')),
  });

  const updateM = useMutation({
    mutationFn: () => dmsConfigService.updateCategory(editRow!.id, { name: editName.trim(), description: editDesc.trim() }),
    onSuccess: async () => {
      toast.success('Category updated');
      setEditRow(null);
      await qc.invalidateQueries({ queryKey: ['dms', 'categories'] });
      await qc.invalidateQueries({ queryKey: [EMPLOYEE_CATEGORIES_QUERY_KEY] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const deactivateM = useMutation({
    mutationFn: (row: CategoryRow) => dmsConfigService.updateCategory(row.id, { is_active: false }),
    onSuccess: async () => {
      toast.success('Category deactivated');
      await qc.invalidateQueries({ queryKey: ['dms', 'categories'] });
      await qc.invalidateQueries({ queryKey: [EMPLOYEE_CATEGORIES_QUERY_KEY] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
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
        ) : !departmentId ? (
          <div className="p-8 text-center text-sm text-ultrion-text-muted">Select a department to see categories.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="bg-ultrion-bg/50 border-b border-ultrion-border">
                  <th className="table-header">Name</th>
                  <th className="table-header">Description</th>
                  <th className="table-header">Status</th>
                  <th className="table-header text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(listQ.data?.items ?? []).map((c) => (
                  <tr key={c.id} className="border-b border-ultrion-border hover:bg-ultrion-accent/[0.02]">
                    <td className="table-cell font-semibold">{c.name}</td>
                    <td className="table-cell text-ultrion-text-secondary">{c.description || '—'}</td>
                    <td className="table-cell">
                      <span
                        className={cn(
                          'text-[10px] font-bold uppercase px-2 py-1 rounded-md border',
                          c.is_active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted',
                        )}
                      >
                        {c.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="table-cell text-right">
                      <TableRowActions
                        onEdit={() => {
                          setEditRow(c);
                          setEditName(c.name);
                          setEditDesc(c.description || '');
                        }}
                        onDelete={() => {
                          if (!window.confirm(`Deactivate category "${c.name}"?`)) return;
                          deactivateM.mutate(c);
                        }}
                        deleteLabel="Deactivate"
                        disableDelete={!c.is_active}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {departmentId && !listQ.isLoading && !listQ.isError && (listQ.data?.items ?? []).length === 0 ? (
          <div className="p-8 text-center text-sm text-ultrion-text-muted">No categories yet for this department.</div>
        ) : null}
      </div>

      {editRow && (
        <div className="fixed inset-0 z-[80] bg-ultrion-navy/50 flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-md rounded-2xl border border-ultrion-border shadow-xl p-6 space-y-4">
            <h3 className="text-sm font-bold">Edit category</h3>
            <FormRow id="edit-cat-name" label="Name" required>
              <input id="edit-cat-name" className={dmsAdminControlClass} value={editName} onChange={(e) => setEditName(e.target.value)} />
            </FormRow>
            <FormRow id="edit-cat-desc" label="Description">
              <input id="edit-cat-desc" className={dmsAdminControlClass} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
            </FormRow>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="text-xs font-bold text-ultrion-text-muted" onClick={() => setEditRow(null)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={updateM.isPending || !editName.trim()}
                onClick={() => updateM.mutate()}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-50"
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
