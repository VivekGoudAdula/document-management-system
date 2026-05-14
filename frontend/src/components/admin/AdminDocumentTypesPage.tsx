import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { dmsConfigService, type MetadataFieldRow } from '../../services/dmsConfigService';
import { companyService } from '../../services/companyService';
import { extractApiError } from '../../lib/axios';
import { cn } from '../../lib/utils';
import { FormRow, dmsAdminControlClass } from '../forms/AdminFormFields';

export default function AdminDocumentTypesPage() {
  const qc = useQueryClient();
  const [companyId, setCompanyId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [exts, setExts] = useState('pdf, docx, png, jpg');
  const [schemaJson, setSchemaJson] = useState('[]');

  const companiesQ = useQuery({ queryKey: ['companies'], queryFn: () => companyService.list() });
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
      let metadata_schema: MetadataFieldRow[] = [];
      try {
        metadata_schema = JSON.parse(schemaJson || '[]');
      } catch {
        throw new Error('metadata_schema must be valid JSON');
      }
      const allowed_extensions = exts.split(',').map((s) => s.trim()).filter(Boolean);
      return dmsConfigService.createDocumentType({
        company_id: companyId,
        department_id: departmentId,
        category_id: categoryId,
        name,
        code,
        description,
        allowed_extensions,
        metadata_schema,
      });
    },
    onSuccess: async () => {
      toast.success('Document type created');
      setName('');
      setCode('');
      setDescription('');
      setSchemaJson('[]');
      await qc.invalidateQueries({ queryKey: ['dms', 'document-types'] });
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
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Document types</h2>
        <p className="mt-1 text-sm text-ultrion-text-secondary">
          Define types, allowed extensions, and metadata schema (JSON array of field objects).
        </p>
      </div>

      <div className="enterprise-card p-6 md:p-8">
        <div className="mb-6 border-b border-ultrion-border pb-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ultrion-text-muted">Configuration</p>
          <p className="mt-1 text-sm font-semibold text-ultrion-text-primary">New document type</p>
        </div>

        <div className="grid max-w-5xl gap-6 md:grid-cols-3">
          <FormRow id="dt-company" label="Organization" required>
            {selectWrap(
              <select
                id="dt-company"
                className={cn(dmsAdminControlClass, 'appearance-none pr-10')}
                value={companyId}
                onChange={(e) => {
                  setCompanyId(e.target.value);
                  setDepartmentId('');
                  setCategoryId('');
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
          <FormRow
            id="dt-schema"
            label="Metadata schema (JSON)"
            hint='Array of objects: field_name, field_type (text|number|date|select|boolean), required, options (for select).'
          >
            <textarea
              id="dt-schema"
              className={cn(dmsAdminControlClass, 'min-h-32 resize-y font-mono text-xs leading-relaxed')}
              placeholder='[{"field_name":"amount","field_type":"number","required":true}]'
              value={schemaJson}
              onChange={(e) => setSchemaJson(e.target.value)}
            />
          </FormRow>
        </div>

        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-ultrion-border pt-6 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={!companyId || !departmentId || !categoryId || !name.trim() || !code.trim() || createM.isPending}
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
        ) : !companyId || !departmentId || !categoryId ? (
          <div className="p-8 text-center text-sm text-ultrion-text-muted">Select organization, department, and category to see types.</div>
        ) : (
          (listQ.data?.items ?? []).map((t) => (
            <div key={t.id} className="border-b border-ultrion-border px-6 py-4 last:border-b-0">
              <p className="font-semibold text-ultrion-text-primary">
                {t.name} <span className="font-normal text-ultrion-text-muted">({t.code})</span>
              </p>
              <p className="mt-1 text-xs text-ultrion-text-muted">{t.description || '—'}</p>
              <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-ultrion-text-muted">
                {(t.metadata_schema || []).length} metadata field(s)
              </p>
            </div>
          ))
        )}
        {companyId && departmentId && categoryId && !listQ.isLoading && !listQ.isError && (listQ.data?.items ?? []).length === 0 ? (
          <div className="p-8 text-center text-sm text-ultrion-text-muted">No document types yet for this category.</div>
        ) : null}
      </div>
    </div>
  );
}
