import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { dmsConfigService, type DocumentTypeRow } from '../../services/dmsConfigService';
import TableRowActions from '../common/TableRowActions';
import { extractApiError } from '../../lib/axios';
import { cn } from '../../lib/utils';
import { FormRow, dmsAdminControlClass } from '../forms/AdminFormFields';
import { useAuthStore } from '../../store/authStore';
import WorkflowBuilderModal, { type WorkflowBuilderValue } from '../workflows/WorkflowBuilderModal';
import type { DocumentTypeWorkflowInput } from '../../services/dmsConfigService';

export default function AdminDocumentTypesPage() {
  const qc = useQueryClient();
  const companyId = useAuthStore((s) => s.user?.company_id?.trim() ?? '');
  const [departmentId, setDepartmentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [exts, setExts] = useState('pdf, docx, png, jpg');
  const [workflowRequired, setWorkflowRequired] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [workflowDraft, setWorkflowDraft] = useState<WorkflowBuilderValue | null>(null);
  const [editRow, setEditRow] = useState<DocumentTypeRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const departmentsQ = useQuery({
    queryKey: ['dms', 'departments', companyId],
    queryFn: async () => (await dmsConfigService.departments({ company_id: companyId })).data,
    enabled: Boolean(companyId),
  });
  const categoriesQ = useQuery({
    queryKey: ['dms', 'categories', companyId, departmentId],
    queryFn: async () => (await dmsConfigService.categories({ company_id: companyId, department_id: departmentId })).data,
    enabled: Boolean(companyId && departmentId),
  });
  const listQ = useQuery({
    queryKey: ['dms', 'document-types', companyId, departmentId, categoryId],
    queryFn: async () =>
      (await dmsConfigService.documentTypes({ company_id: companyId, department_id: departmentId, category_id: categoryId })).data,
    enabled: Boolean(companyId && departmentId && categoryId),
  });

  const createM = useMutation({
    mutationFn: () => {
      const allowed_extensions = exts.split(',').map((s) => s.trim()).filter(Boolean);
      const workflow: DocumentTypeWorkflowInput | undefined =
        workflowRequired && workflowDraft
          ? {
              workflow_name: workflowDraft.workflow_name,
              description: workflowDraft.description,
              levels: workflowDraft.levels,
            }
          : undefined;
      return dmsConfigService.createDocumentType({
        department_id: departmentId,
        category_id: categoryId,
        name,
        code,
        description,
        allowed_extensions,
        metadata_schema: [],
        workflow_required: workflowRequired,
        workflow,
      });
    },
    onSuccess: async () => {
      toast.success('Document type created');
      setName('');
      setCode('');
      setDescription('');
      setWorkflowRequired(false);
      setWorkflowDraft(null);
      setBuilderOpen(false);
      await qc.invalidateQueries({ queryKey: ['dms', 'document-types'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Failed')),
  });

  const updateM = useMutation({
    mutationFn: () => dmsConfigService.updateDocumentType(editRow!.id, { name: editName.trim(), description: editDesc.trim() }),
    onSuccess: async () => {
      toast.success('Document type updated');
      setEditRow(null);
      await qc.invalidateQueries({ queryKey: ['dms', 'document-types'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const deactivateM = useMutation({
    mutationFn: (row: DocumentTypeRow) => dmsConfigService.updateDocumentType(row.id, { is_active: false }),
    onSuccess: async () => {
      toast.success('Document type deactivated');
      await qc.invalidateQueries({ queryKey: ['dms', 'document-types'] });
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
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Document types</h2>
        <p className="mt-1 text-sm text-ultrion-text-secondary">Define types and allowed file extensions for uploads.</p>
      </div>

      <div className="enterprise-card p-6 md:p-8">
        <div className="mb-6 border-b border-ultrion-border pb-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ultrion-text-muted">Configuration</p>
          <p className="mt-1 text-sm font-semibold text-ultrion-text-primary">New document type</p>
        </div>

        <div className="grid max-w-5xl gap-6 md:grid-cols-3">
          <FormRow id="dt-dept" label="Department" required>
            {selectWrap(
              <select
                id="dt-dept"
                className={cn(dmsAdminControlClass, 'appearance-none pr-10')}
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setCategoryId('');
                }}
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

          <FormRow id="dt-cat" label="Category" required>
            {selectWrap(
              <select
                id="dt-cat"
                className={cn(dmsAdminControlClass, 'appearance-none pr-10')}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                disabled={!departmentId}
              >
                <option value="">Select category…</option>
                {(categoriesQ.data?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>,
            )}
          </FormRow>
        </div>

        <div className="mt-6 grid max-w-5xl gap-6 md:grid-cols-2">
          <FormRow id="dt-name" label="Type name" required hint="Human-readable label in the repository.">
            <input id="dt-name" className={dmsAdminControlClass} placeholder="e.g. Purchase order" value={name} onChange={(e) => setName(e.target.value)} />
          </FormRow>
          <FormRow id="dt-code" label="Code" required hint="Short unique code within the company (stored uppercase).">
            <input id="dt-code" className={dmsAdminControlClass} placeholder="e.g. PO" value={code} onChange={(e) => setCode(e.target.value)} />
          </FormRow>
        </div>

        <div className="mt-6 grid max-w-5xl gap-6">
          <FormRow id="dt-desc" label="Description" hint="Optional.">
            <input
              id="dt-desc"
              className={dmsAdminControlClass}
              placeholder="What this type is used for"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormRow>
          <FormRow id="dt-ext" label="Allowed extensions" hint="Comma-separated, without dots (e.g. pdf, docx).">
            <input
              id="dt-ext"
              className={dmsAdminControlClass}
              placeholder="pdf, docx, png"
              value={exts}
              onChange={(e) => setExts(e.target.value)}
            />
          </FormRow>
        </div>

        <div className="mt-8 max-w-5xl rounded-xl border border-ultrion-border bg-ultrion-bg/30 p-5 space-y-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ultrion-text-muted">Workflow configuration</p>
            <p className="mt-1 text-sm text-ultrion-text-secondary">Require multi-level approval when employees upload this type.</p>
          </div>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={workflowRequired}
              onChange={(e) => {
                const on = e.target.checked;
                setWorkflowRequired(on);
                if (on) setBuilderOpen(true);
                else setWorkflowDraft(null);
              }}
              className="size-4 rounded border-ultrion-border"
            />
            <span className="text-sm font-semibold text-ultrion-text-primary">Workflow required?</span>
          </label>
          {workflowRequired ? (
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={cn(
                  'text-[10px] font-bold uppercase px-2 py-1 rounded-md border',
                  workflowDraft
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-800',
                )}
              >
                {workflowDraft ? `${workflowDraft.levels.length} level(s) configured` : 'Not configured'}
              </span>
              <button
                type="button"
                onClick={() => setBuilderOpen(true)}
                className="text-xs font-bold text-ultrion-navy underline-offset-2 hover:underline"
              >
                {workflowDraft ? 'Edit workflow' : 'Configure workflow'}
              </button>
            </div>
          ) : null}
        </div>

        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-ultrion-border pt-6 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={
              !companyId ||
              !departmentId ||
              !categoryId ||
              !name.trim() ||
              !code.trim() ||
              (workflowRequired && !workflowDraft) ||
              createM.isPending
            }
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-ultrion-navy px-6 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-ultrion-navy/90 disabled:opacity-40"
            onClick={() => createM.mutate()}
          >
            {createM.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Create document type
          </button>
        </div>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-ultrion-border bg-ultrion-bg/40 px-6 py-3">
          <span className="text-xs font-bold uppercase tracking-widest text-ultrion-text-muted">Types in category</span>
          {listQ.isLoading ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-ultrion-text-muted">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Loading
            </span>
          ) : null}
        </div>
        {listQ.isError ? (
          <div className="px-6 py-8 text-center text-sm text-red-600">{extractApiError(listQ.error, 'Could not load document types.')}</div>
        ) : !departmentId || !categoryId ? (
          <div className="p-8 text-center text-sm text-ultrion-text-muted">Select department and category to see types.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="bg-ultrion-bg/50 border-b border-ultrion-border">
                  <th className="table-header">Name</th>
                  <th className="table-header">Code</th>
                  <th className="table-header">Workflow</th>
                  <th className="table-header">Status</th>
                  <th className="table-header text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(listQ.data?.items ?? []).map((t) => (
                  <tr key={t.id} className="border-b border-ultrion-border hover:bg-ultrion-accent/[0.02]">
                    <td className="table-cell font-semibold">{t.name}</td>
                    <td className="table-cell font-mono text-xs">{t.code}</td>
                    <td className="table-cell">
                      <span
                        className={cn(
                          'text-[10px] font-bold uppercase px-2 py-1 rounded-md border',
                          t.workflow_required
                            ? 'border-blue-200 bg-blue-50 text-blue-800'
                            : 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted',
                        )}
                      >
                        {t.workflow_required ? 'Required' : 'None'}
                      </span>
                    </td>
                    <td className="table-cell">
                      <span
                        className={cn(
                          'text-[10px] font-bold uppercase px-2 py-1 rounded-md border',
                          t.is_active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted',
                        )}
                      >
                        {t.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="table-cell text-right">
                      <TableRowActions
                        onEdit={() => {
                          setEditRow(t);
                          setEditName(t.name);
                          setEditDesc(t.description || '');
                        }}
                        onDelete={() => {
                          if (!window.confirm(`Deactivate document type "${t.name}"?`)) return;
                          deactivateM.mutate(t);
                        }}
                        deleteLabel="Deactivate"
                        disableDelete={!t.is_active}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {companyId && departmentId && categoryId && !listQ.isLoading && !listQ.isError && (listQ.data?.items ?? []).length === 0 ? (
          <div className="p-8 text-center text-sm text-ultrion-text-muted">No document types yet for this category.</div>
        ) : null}
      </div>

      <WorkflowBuilderModal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        companyId={companyId}
        departmentId={departmentId}
        documentTypeName={name.trim() || 'Document type'}
        initial={workflowDraft ?? undefined}
        onConfirm={(value) => {
          setWorkflowDraft(value);
          setBuilderOpen(false);
        }}
      />

      {editRow && (
        <div className="fixed inset-0 z-[80] bg-ultrion-navy/50 flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-md rounded-2xl border border-ultrion-border shadow-xl p-6 space-y-4">
            <h3 className="text-sm font-bold">Edit document type</h3>
            <p className="text-xs text-ultrion-text-muted">Code: {editRow.code}</p>
            <FormRow id="edit-dt-name" label="Name" required>
              <input id="edit-dt-name" className={dmsAdminControlClass} value={editName} onChange={(e) => setEditName(e.target.value)} />
            </FormRow>
            <FormRow id="edit-dt-desc" label="Description">
              <input id="edit-dt-desc" className={dmsAdminControlClass} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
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
