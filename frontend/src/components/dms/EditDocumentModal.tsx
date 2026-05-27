import React, { useEffect, useState } from 'react';
import { Loader2, Pencil, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { dmsConfigService } from '../../services/dmsConfigService';
import { dmsDocumentService, type RepositoryDocumentRow } from '../../services/dmsDocumentService';
import DynamicMetadataForm from './DynamicMetadataForm';
import { FormRow } from '../forms/AdminFormFields';
import { extractApiError } from '../../lib/axios';

interface EditDocumentModalProps {
  isOpen: boolean;
  document: RepositoryDocumentRow | null;
  onClose: () => void;
}

export default function EditDocumentModal({ isOpen, document, onClose }: EditDocumentModalProps) {
  const qc = useQueryClient();
  const docId = document?.id ?? '';
  const departmentId = document?.department_id ?? '';
  const currentCategoryId = document?.category_id ?? '';
  const currentTypeId = document?.document_type_id ?? '';

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [documentTypeId, setDocumentTypeId] = useState('');
  const [metadataValues, setMetadataValues] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!isOpen || !document) return;
    setTitle(document.title || '');
    setDescription(document.description || '');
    setTagsText((document.tags ?? []).join(', '));
    setCategoryId(document.category_id ?? '');
    setDocumentTypeId(document.document_type_id ?? '');
    const next: Record<string, string> = {};
    const raw = document.metadata_values || {};
    Object.entries(raw).forEach(([k, v]) => {
      next[k] = v === null || v === undefined ? '' : String(v);
    });
    setMetadataValues(next);
  }, [isOpen, document]);

  const categoriesQ = useQuery({
    queryKey: ['dms', 'edit', 'categories', departmentId],
    queryFn: async () => {
      if (!departmentId) return [];
      const { data } = await dmsConfigService.workspaceCategories({ department_id: departmentId });
      return data.items;
    },
    enabled: isOpen && Boolean(departmentId),
  });

  const typesQ = useQuery({
    queryKey: ['dms', 'edit', 'types', departmentId, categoryId],
    queryFn: async () => {
      if (!departmentId || !categoryId) return [];
      const { data } = await dmsConfigService.workspaceDocumentTypes({ department_id: departmentId, category_id: categoryId });
      return data.items;
    },
    enabled: isOpen && Boolean(departmentId && categoryId),
  });

  const schemaQ = useQuery({
    queryKey: ['dms', 'edit', 'type-schema', documentTypeId],
    queryFn: async () => {
      if (!documentTypeId) return null;
      const { data } = await dmsConfigService.getDocumentTypeSchema(documentTypeId);
      return data.document_type;
    },
    enabled: isOpen && Boolean(documentTypeId),
  });

  const metadataSchema = schemaQ.data?.metadata_schema ?? [];

  const editM = useMutation({
    mutationFn: async () => {
      if (!docId) throw new Error('Missing document id');
      if (!categoryId || !documentTypeId) throw new Error('Select category and document type');

      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const fd = new FormData();
      fd.append('title', title.trim());
      fd.append('description', description ?? '');
      fd.append('tags', JSON.stringify(tags));
      fd.append('category_id', categoryId);
      fd.append('document_type_id', documentTypeId);
      fd.append('metadata_values', JSON.stringify(metadataValues));
      return dmsDocumentService.edit(docId, fd);
    },
    onSuccess: async () => {
      toast.success('Document updated');
      await qc.invalidateQueries({ queryKey: ['dms', 'documents'] });
      await qc.invalidateQueries({ queryKey: ['dms', 'document', docId] });
      onClose();
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const canSave = Boolean(isOpen && document && categoryId && documentTypeId && !editM.isPending);

  const typeOptions = typesQ.data ?? [];
  const categoryOptions = categoriesQ.data ?? [];

  const isLoadingSchema = schemaQ.isLoading;

  if (!isOpen || !document) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
      <div className="bg-white w-full max-w-3xl max-h-[92vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-ultrion-border flex justify-between items-center shrink-0">
          <div className="flex items-center gap-3">
            <Pencil size={20} className="text-ultrion-accent" />
            <div>
              <h3 className="text-lg font-semibold text-ultrion-text-primary">Edit document</h3>
                <p className="text-xs text-ultrion-text-muted truncate">
                  {document.original_name}
                  {document.version ? ` · v${document.version}` : ''}
                </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-ultrion-bg text-ultrion-text-muted">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <div className="grid gap-5 md:grid-cols-2">
            <FormRow id="edit-title" label="Document name">
              <input className="enterprise-input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </FormRow>
            <FormRow id="edit-tags" label="Tags (comma separated)">
              <input className="enterprise-input" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
            </FormRow>
          </div>

          <FormRow id="edit-desc" label="Description">
            <textarea className="enterprise-input min-h-[90px] py-3 resize-y" value={description} onChange={(e) => setDescription(e.target.value)} />
          </FormRow>

          <p className="text-xs text-ultrion-text-muted rounded-xl border border-ultrion-border bg-ultrion-bg/30 px-4 py-3">
            To change the file, use <span className="font-semibold text-ultrion-text-primary">Upload new version</span> in the
            document workspace. Previous files are preserved in version history.
          </p>

          <div className="grid gap-5 md:grid-cols-2">
            <FormRow id="edit-category" label="Category">
              <select
                className="enterprise-input"
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setDocumentTypeId('');
                  setMetadataValues({});
                }}
              >
                <option value="">Select category…</option>
                {categoryOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormRow>

            <FormRow id="edit-type" label="Document type">
              <select
                className="enterprise-input"
                value={documentTypeId}
                onChange={(e) => {
                  setDocumentTypeId(e.target.value);
                  setMetadataValues({});
                }}
                disabled={!categoryId}
              >
                <option value="">Select type…</option>
                {typeOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </FormRow>
          </div>

          {isLoadingSchema ? (
            <div className="flex items-center gap-2 text-ultrion-text-muted">
              <Loader2 className="animate-spin" size={18} />
              Loading metadata schema…
            </div>
          ) : (
            <DynamicMetadataForm
              schema={metadataSchema as any}
              values={metadataValues}
              onChange={(field, value) => setMetadataValues((m) => ({ ...m, [field]: value }))}
            />
          )}
        </div>

        <div className="px-5 py-4 border-t border-ultrion-border flex justify-end gap-3 shrink-0">
          <button
            type="button"
            className="rounded-xl border border-ultrion-border bg-white px-5 py-3 text-sm font-bold text-ultrion-text-primary hover:border-ultrion-accent/30"
            onClick={onClose}
            disabled={editM.isPending}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-xl border border-white/10 bg-ultrion-navy px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-ultrion-navy/90 disabled:opacity-50"
            disabled={!canSave}
            onClick={() => editM.mutate()}
          >
            {editM.isPending ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="animate-spin" size={18} />
                Saving…
              </span>
            ) : (
              'Save changes'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

