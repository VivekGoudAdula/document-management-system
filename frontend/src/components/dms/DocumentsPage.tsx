import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Download, Eye, Loader2, Pencil, Search, Share2, Shield, Trash2, Upload, X } from 'lucide-react';
import DocumentActivityDrawer from '../audit/DocumentActivityDrawer';
import { toast } from 'sonner';
import { useAuthStore } from '../../store/authStore';
import { dmsDocumentService, type RepositoryDocumentRow } from '../../services/dmsDocumentService';
import { dmsConfigService } from '../../services/dmsConfigService';
import { extractApiError } from '../../lib/axios';
import { cn } from '../../lib/utils';
import { canPickDepartmentFilter, hasCompanyDocumentAccess } from '../../lib/accessControl';
import { FormRow } from '../forms/AdminFormFields';
import DocumentWorkspaceModal from './DocumentWorkspaceModal';
import DynamicMetadataForm from './DynamicMetadataForm';
import EditDocumentModal from './EditDocumentModal';
import ShareDocumentModal from './ShareDocumentModal';
import DeleteDocumentModal from './DeleteDocumentModal';

const uploadControlClass =
  'enterprise-input w-full min-h-[2.75rem] rounded-xl border-ultrion-border bg-white shadow-sm transition-shadow focus:shadow-md focus:border-ultrion-accent/40';

function workflowBadgeClass(status?: string) {
  const s = (status || 'none').toLowerCase();
  if (s === 'approved') return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (s === 'rejected') return 'border-red-200 bg-red-50 text-red-800';
  if (s === 'pending_approval' || s === 'under_review') return 'border-amber-200 bg-amber-50 text-amber-900';
  if (s === 'returned') return 'border-orange-200 bg-orange-50 text-orange-900';
  return 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted';
}

function workflowBadgeLabel(status?: string) {
  const s = (status || 'none').toLowerCase();
  if (s === 'pending_approval') return 'Pending approval';
  if (s === 'under_review') return 'Under review';
  if (s === 'returned') return 'Returned';
  if (s === 'approved') return 'Approved';
  if (s === 'rejected') return 'Rejected';
  if (s === 'none' || !s) return 'No workflow';
  return s.replace(/_/g, ' ');
}

export default function DocumentsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { docId, categoryId: routeCategoryId } = useParams<{ docId?: string; categoryId?: string }>();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const companyId = user?.company_id?.trim() ?? '';
  const isAdminPortal = location.pathname.startsWith('/admin/');
  const isEmployeeCategoryView = !isAdminPortal && location.pathname.includes('/categories/');
  const lockedCategoryId = isEmployeeCategoryView ? (routeCategoryId?.trim() ?? '') : '';
  const assignedDepartmentId = user?.department_id?.trim() ?? '';
  const showDepartmentPicker = isAdminPortal || canPickDepartmentFilter(user);
  const browseAllDepartments = hasCompanyDocumentAccess(user);
  const base = isAdminPortal
    ? '/admin/documents'
    : lockedCategoryId
      ? `/employee/categories/${lockedCategoryId}`
      : '/employee/documents';

  const [page, setPage] = useState(1);
  const pageSize = 12;
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const effectiveDepartmentId = showDepartmentPicker
    ? departmentId || (browseAllDepartments ? '' : assignedDepartmentId)
    : assignedDepartmentId;
  const [categoryFilter, setCategoryFilter] = useState('');
  const effectiveCategoryId = lockedCategoryId || categoryFilter;
  const [documentTypeId, setDocumentTypeId] = useState('');
  const [workflowStatus, setWorkflowStatus] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [activityDocId, setActivityDocId] = useState<string | null>(null);
  const [activityTitle, setActivityTitle] = useState('');
  const [editDoc, setEditDoc] = useState<RepositoryDocumentRow | null>(null);
  const [shareDoc, setShareDoc] = useState<RepositoryDocumentRow | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<RepositoryDocumentRow | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [metaValues, setMetaValues] = useState<Record<string, string>>({});
  const [fileDrag, setFileDrag] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const onFileDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setFileDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  }, []);

  const onFileDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setFileDrag(true);
  }, []);

  const onFileDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    setFileDrag(false);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!lockedCategoryId) return;
    setCategoryFilter(lockedCategoryId);
    setPage(1);
  }, [lockedCategoryId]);

  const departmentsQ = useQuery({
    queryKey: ['dms', 'departments', companyId, isAdminPortal],
    queryFn: async () => {
      if (isAdminPortal) {
        return (await dmsConfigService.departments({ company_id: companyId || undefined })).data;
      }
      return (await dmsConfigService.workspaceDepartments()).data;
    },
    enabled: showDepartmentPicker && Boolean(companyId),
  });

  const categoriesQ = useQuery({
    queryKey: ['dms', 'categories', companyId, effectiveDepartmentId, isAdminPortal],
    queryFn: async () => {
      if (isAdminPortal) {
        return (await dmsConfigService.categories({ company_id: companyId, department_id: effectiveDepartmentId })).data;
      }
      return (await dmsConfigService.workspaceCategories({ department_id: effectiveDepartmentId })).data;
    },
    enabled: Boolean(companyId && (effectiveDepartmentId || browseAllDepartments)),
  });

  const activeCategory = useMemo(
    () => (categoriesQ.data?.items ?? []).find((c) => c.id === effectiveCategoryId),
    [categoriesQ.data?.items, effectiveCategoryId],
  );

  const typesQ = useQuery({
    queryKey: ['dms', 'types', companyId, effectiveDepartmentId, effectiveCategoryId, isAdminPortal],
    queryFn: async () => {
      if (isAdminPortal) {
        return (
          await dmsConfigService.documentTypes({
            company_id: companyId,
            department_id: effectiveDepartmentId,
            category_id: effectiveCategoryId,
          })
        ).data;
      }
      return (
        await dmsConfigService.workspaceDocumentTypes({
          department_id: effectiveDepartmentId,
          category_id: effectiveCategoryId,
        })
      ).data;
    },
    enabled: Boolean(companyId && effectiveDepartmentId && effectiveCategoryId),
  });

  const selectedType = useMemo(
    () => typesQ.data?.items.find((t) => t.id === documentTypeId),
    [typesQ.data?.items, documentTypeId],
  );

  const schemaQ = useQuery({
    queryKey: ['dms', 'type-schema', documentTypeId],
    queryFn: async () => (await dmsConfigService.getDocumentTypeSchema(documentTypeId)).data.document_type,
    enabled: Boolean(documentTypeId) && uploadOpen,
  });

  const metadataSchema = schemaQ.data?.metadata_schema ?? [];
  const showMetadataSection = metadataSchema.length > 0;

  const listQ = useQuery({
    queryKey: [
      'dms',
      'documents',
      page,
      pageSize,
      debouncedSearch,
      companyId,
      effectiveDepartmentId,
      effectiveCategoryId,
      documentTypeId,
      workflowStatus,
    ],
    queryFn: () =>
      dmsDocumentService.list({
        page,
        page_size: pageSize,
        search: debouncedSearch || undefined,
        company_id: companyId || undefined,
        department_id: effectiveDepartmentId || undefined,
        category_id: effectiveCategoryId || undefined,
        document_type_id: documentTypeId || undefined,
        workflow_status: workflowStatus || undefined,
      }),
    enabled: Boolean(companyId && (showDepartmentPicker || assignedDepartmentId)),
  });

  const uploadM = useMutation({
    mutationFn: async () => {
      if (!file || !companyId || !effectiveDepartmentId || !effectiveCategoryId || !documentTypeId) {
        throw new Error('Select hierarchy and file');
      }
      const fd = new FormData();
      fd.append('department_id', effectiveDepartmentId);
      fd.append('category_id', effectiveCategoryId);
      fd.append('document_type_id', documentTypeId);
      fd.append('title', title || file.name);
      fd.append('description', description);
      fd.append('metadata_values', JSON.stringify(metaValues));
      fd.append('file', file);
      return dmsDocumentService.upload(fd);
    },
    onSuccess: async () => {
      toast.success('Document uploaded');
      setUploadOpen(false);
      setFile(null);
      setTitle('');
      setDescription('');
      setMetaValues({});
      await qc.invalidateQueries({ queryKey: ['dms', 'documents'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Upload failed')),
  });

  const items = listQ.data?.items ?? [];
  const total = listQ.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const workspaceOpen = Boolean(docId);

  return (
    <div className="p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">
            {lockedCategoryId && activeCategory?.name ? activeCategory.name : 'Documents'}
          </h2>
          <p className="text-sm text-ultrion-text-secondary mt-1">
            {isAdminPortal
              ? 'Universal repository — filters follow your organization configuration.'
              : lockedCategoryId
                ? `All documents in the ${activeCategory?.name ?? 'selected'} category.`
                : browseAllDepartments
                  ? 'Browse documents across all departments in your company.'
                  : assignedDepartmentId
                    ? `All categories in ${user?.department?.trim() || 'your department'}.`
                    : 'Your account is not assigned to a department yet.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            disabled={!companyId || (!isAdminPortal && !assignedDepartmentId)}
            className="inline-flex items-center gap-2 rounded-xl bg-ultrion-navy text-white px-4 py-2.5 text-sm font-bold border border-white/10 hover:bg-ultrion-navy/90 disabled:opacity-40"
          >
            <Upload size={18} />
            Upload
          </button>
        </div>
      </div>

      <div className="enterprise-card p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {showDepartmentPicker ? (
          <select
            className="enterprise-input"
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setCategoryFilter('');
              setDocumentTypeId('');
              setPage(1);
            }}
            disabled={!companyId}
          >
            <option value="">{browseAllDepartments ? 'All departments' : 'Department…'}</option>
            {(departmentsQ.data?.items ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        ) : null}
        {!lockedCategoryId ? (
          <select
            className="enterprise-input"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setDocumentTypeId('');
              setPage(1);
            }}
            disabled={!effectiveDepartmentId}
          >
            <option value="">Category…</option>
            {(categoriesQ.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : null}
        <select
          className="enterprise-input"
          value={documentTypeId}
          onChange={(e) => {
            setDocumentTypeId(e.target.value);
            setPage(1);
          }}
          disabled={!effectiveCategoryId}
        >
          <option value="">Document type…</option>
          {(typesQ.data?.items ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.code})
            </option>
          ))}
        </select>
        <div className="relative xl:col-span-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={16} />
          <input
            className="enterprise-input pl-9 w-full"
            placeholder="Search title or file…"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          className="enterprise-input"
          value={workflowStatus}
          onChange={(e) => {
            setWorkflowStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Workflow status…</option>
          <option value="none">None</option>
          <option value="pending_approval">Pending approval</option>
          <option value="under_review">Under review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="px-6 py-3 border-b border-ultrion-border flex justify-between items-center bg-ultrion-bg/40">
          <span className="text-xs font-bold uppercase tracking-widest text-ultrion-text-muted">Repository</span>
          <span className="text-xs text-ultrion-text-muted tabular-nums">
            {total} document{total === 1 ? '' : 's'}
          </span>
        </div>
        {listQ.isLoading ? (
          <div className="flex justify-center py-16 text-ultrion-text-muted gap-2 items-center">
            <Loader2 className="animate-spin" size={20} />
            Loading
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center text-sm text-ultrion-text-muted">No documents match these filters.</div>
        ) : (
          <div className="divide-y divide-ultrion-border">
            {items.map((row: RepositoryDocumentRow) => (
              <div
                key={row.id}
                className="w-full px-6 py-4 hover:bg-ultrion-bg/60 flex gap-4 items-start transition-colors"
              >
                <button
                  type="button"
                  onClick={() => navigate(`${base}/${row.id}`)}
                  className="flex gap-4 items-start flex-1 min-w-0 text-left"
                >
                  <div className="w-10 h-10 rounded-xl border border-ultrion-border bg-white flex items-center justify-center text-ultrion-accent shrink-0">
                    <Eye size={20} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-ultrion-text-primary truncate">{row.title || row.original_name}</p>
                    <p className="text-xs text-ultrion-text-muted mt-1">
                      {[row.department_name, row.category_name, row.document_type_name].filter(Boolean).join(' · ') || '—'}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border tracking-wider border-ultrion-border bg-white text-ultrion-navy">
                        v{row.current_version ?? row.version ?? 1}
                      </span>
                      <span
                        className={cn(
                          'text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border tracking-wider',
                          workflowBadgeClass(row.workflow_status),
                        )}
                      >
                        {workflowBadgeLabel(row.workflow_status)}
                      </span>
                      {row.uploaded_at ? (
                        <span className="text-[10px] text-ultrion-text-muted uppercase tracking-wider">
                          {format(new Date(row.uploaded_at), 'MMM d, yyyy')}
                        </span>
                      ) : null}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  title="Edit"
                  disabled={
                    !(
                      user?.role === 'company_admin' ||
                      user?.role === 'department_poc' ||
                      (row.uploaded_by ? row.uploaded_by === user?.id : false)
                    )
                  }
                  className="shrink-0 rounded-xl border border-ultrion-border px-2 py-2 text-ultrion-navy hover:bg-ultrion-bg disabled:opacity-40 disabled:pointer-events-none"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setEditDoc(row);
                  }}
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  title="Share"
                  disabled={!(user?.role === 'company_admin' || user?.role === 'department_poc')}
                  className="shrink-0 rounded-xl border border-ultrion-border px-2 py-2 text-ultrion-navy hover:bg-ultrion-bg disabled:opacity-40 disabled:pointer-events-none"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setShareDoc(row);
                  }}
                >
                  <Share2 size={16} />
                </button>
                <button
                  type="button"
                  title="Download"
                  className="shrink-0 rounded-xl border border-ultrion-border px-2 py-2 text-ultrion-navy hover:bg-ultrion-bg"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dmsDocumentService.download(row.id, row.original_name);
                  }}
                >
                  <Download size={16} />
                </button>
                <button
                  type="button"
                  title="Delete"
                  disabled={!(user?.role === 'company_admin' || user?.role === 'department_poc')}
                  className="shrink-0 rounded-xl border border-ultrion-border px-2 py-2 text-red-700 hover:bg-red-50 disabled:opacity-40 disabled:pointer-events-none"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDeleteDoc(row);
                  }}
                >
                  <Trash2 size={16} />
                </button>
                <button
                  type="button"
                  title="View activity"
                  className="shrink-0 rounded-xl border border-ultrion-border px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-ultrion-navy hover:bg-ultrion-bg flex items-center gap-1.5"
                  onClick={() => {
                    setActivityDocId(row.id);
                    setActivityTitle(row.title || row.original_name || '');
                  }}
                >
                  <Shield size={14} />
                  Activity
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="px-6 py-3 border-t border-ultrion-border flex justify-between items-center">
          <button
            type="button"
            disabled={page <= 1}
            className="text-xs font-bold uppercase tracking-widest text-ultrion-text-muted disabled:opacity-30"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span className="text-xs text-ultrion-text-muted">
            Page {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            className="text-xs font-bold uppercase tracking-widest text-ultrion-text-muted disabled:opacity-30"
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </div>

      {uploadOpen ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-ultrion-navy/70 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-doc-title"
            className="enterprise-card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6 shadow-xl"
          >
            <div className="mb-6 flex items-start justify-between gap-4 border-b border-ultrion-border pb-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ultrion-text-muted">Repository</p>
                <h3 id="upload-doc-title" className="mt-1 text-lg font-semibold tracking-tight text-ultrion-text-primary">
                  Upload document
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ultrion-text-muted">
                  Choose classification, then fill details. Extra fields load from the document type schema.
                </p>
              </div>
              <button
                type="button"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ultrion-border bg-white text-ultrion-text-muted transition-colors hover:border-ultrion-accent/30 hover:text-ultrion-text-primary"
                onClick={() => setUploadOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-8">
              <section>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ultrion-text-primary">Classification</p>
                  <span className="rounded-full border border-ultrion-border bg-ultrion-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ultrion-text-muted">
                    Step 1
                  </span>
                </div>
                <div className={cn('grid gap-5', isAdminPortal ? 'md:grid-cols-3' : 'md:grid-cols-2')}>
                  {isAdminPortal ? (
                    <FormRow id="upload-dept" label="Department" required hint="Where this record belongs in your org tree.">
                      <div className="relative">
                        <select
                          id="upload-dept"
                          className={cn(uploadControlClass, 'appearance-none pr-9')}
                          value={departmentId}
                          onChange={(e) => {
                            setDepartmentId(e.target.value);
                            setCategoryFilter('');
                            setDocumentTypeId('');
                          }}
                        >
                          <option value="">Select department…</option>
                          {(departmentsQ.data?.items ?? []).map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted">▾</span>
                      </div>
                    </FormRow>
                  ) : null}
                  {lockedCategoryId ? (
                    <FormRow id="upload-cat-fixed" label="Category" hint="Fixed for this workspace view.">
                      <input
                        id="upload-cat-fixed"
                        className={cn(uploadControlClass, 'bg-ultrion-bg')}
                        readOnly
                        value={activeCategory?.name ?? 'Category'}
                      />
                    </FormRow>
                  ) : (
                    <FormRow id="upload-cat" label="Category" required hint="Sub-area within the department.">
                      <div className="relative">
                        <select
                          id="upload-cat"
                          className={cn(uploadControlClass, 'appearance-none pr-9')}
                          value={categoryFilter}
                          onChange={(e) => {
                            setCategoryFilter(e.target.value);
                            setDocumentTypeId('');
                          }}
                          disabled={!effectiveDepartmentId}
                        >
                          <option value="">Select category…</option>
                          {(categoriesQ.data?.items ?? []).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted">▾</span>
                      </div>
                    </FormRow>
                  )}
                  <FormRow
                    id="upload-type"
                    label="Document type"
                    required
                    hint={
                      selectedType
                        ? `Allowed extensions: ${(selectedType.allowed_extensions || []).join(', ') || 'any'}`
                        : 'Defines workflow and optional metadata fields.'
                    }
                  >
                    <div className="relative">
                      <select
                        id="upload-type"
                        className={cn(uploadControlClass, 'appearance-none pr-9')}
                        value={documentTypeId}
                        onChange={(e) => setDocumentTypeId(e.target.value)}
                        disabled={!effectiveCategoryId}
                      >
                        <option value="">Select type…</option>
                        {(typesQ.data?.items ?? []).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted">▾</span>
                    </div>
                  </FormRow>
                </div>
              </section>

              <section>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ultrion-text-primary">Details</p>
                  <span className="rounded-full border border-ultrion-border bg-ultrion-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ultrion-text-muted">
                    Step 2
                  </span>
                </div>
                <div className="grid gap-5 md:grid-cols-2">
                  <FormRow id="upload-title" label="Title" hint="Shown in lists and search. Defaults to file name if empty.">
                    <input
                      id="upload-title"
                      className={uploadControlClass}
                      placeholder="e.g. Q4 vendor agreement"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </FormRow>
                  <FormRow id="upload-desc" label="Description" hint="Optional context for reviewers.">
                    <textarea
                      id="upload-desc"
                      className={cn(uploadControlClass, 'min-h-22 resize-y py-3')}
                      placeholder="Short summary or notes…"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </FormRow>
                </div>
              </section>

              {showMetadataSection ? (
              <section>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ultrion-text-primary">Type-specific metadata</p>
                  <span className="rounded-full border border-ultrion-border bg-ultrion-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ultrion-text-muted">
                    Step 3
                  </span>
                </div>
                <DynamicMetadataForm
                  schema={metadataSchema}
                  values={metaValues}
                  onChange={(field, value) => setMetaValues((m) => ({ ...m, [field]: value }))}
                />
              </section>
              ) : null}

              <section>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ultrion-text-primary">File</p>
                  <span className="rounded-full border border-ultrion-border bg-ultrion-bg px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ultrion-text-muted">
                    {showMetadataSection ? 'Step 4' : 'Step 3'}
                  </span>
                </div>
                <FormRow id="upload-file" label="Attachment" required hint="Drag and drop here, or browse. One file per upload.">
                  <input
                    ref={fileInputRef}
                    id="upload-file"
                    type="file"
                    className="sr-only"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                  <div
                    onDragEnter={onFileDragOver}
                    onDragOver={onFileDragOver}
                    onDragLeave={onFileDragLeave}
                    onDrop={onFileDrop}
                  >
                    <button
                      type="button"
                      disabled={uploadM.isPending}
                      onClick={() => fileInputRef.current?.click()}
                      className={cn(
                        'flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-all',
                        fileDrag
                          ? 'border-ultrion-accent bg-ultrion-accent/5'
                          : 'border-ultrion-border bg-ultrion-bg/30 hover:border-ultrion-accent/40 hover:bg-ultrion-bg/50',
                        uploadM.isPending && 'pointer-events-none opacity-50',
                      )}
                    >
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-ultrion-border bg-white text-ultrion-accent">
                      <Upload size={22} aria-hidden />
                    </div>
                    <p className="text-sm font-semibold text-ultrion-text-primary">
                      {file ? file.name : 'Drop a file or click to browse'}
                    </p>
                    <p className="max-w-sm text-xs text-ultrion-text-muted">
                      {file ? `${(file.size / 1024).toFixed(1)} KB · change file by clicking again` : 'PDF, images, Office, and archives supported when allowed by type.'}
                    </p>
                    </button>
                  </div>
                </FormRow>
              </section>
            </div>

            <div className="mt-8 flex flex-col-reverse gap-3 border-t border-ultrion-border pt-6 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={uploadM.isPending}
                className="rounded-xl border border-ultrion-border bg-white px-5 py-3 text-sm font-bold text-ultrion-text-primary transition-colors hover:border-ultrion-accent/30 disabled:opacity-50"
                onClick={() => setUploadOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => uploadM.mutate()}
                disabled={uploadM.isPending}
                className="rounded-xl border border-white/10 bg-ultrion-navy px-6 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-ultrion-navy/90 disabled:opacity-50"
              >
                {uploadM.isPending ? (
                  <span className="inline-flex items-center justify-center gap-2">
                    <Loader2 className="animate-spin" size={18} />
                    Uploading…
                  </span>
                ) : (
                  'Upload to repository'
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <DocumentActivityDrawer
        isOpen={Boolean(activityDocId)}
        documentId={activityDocId}
        documentTitle={activityTitle}
        onClose={() => setActivityDocId(null)}
      />
      <EditDocumentModal
        isOpen={Boolean(editDoc)}
        document={editDoc}
        onClose={() => setEditDoc(null)}
      />
      <ShareDocumentModal
        isOpen={Boolean(shareDoc)}
        document={shareDoc}
        onClose={() => setShareDoc(null)}
      />
      <DeleteDocumentModal
        isOpen={Boolean(deleteDoc)}
        document={deleteDoc}
        onClose={() => setDeleteDoc(null)}
        onDeleted={() => {
          if (deleteDoc?.id && deleteDoc.id === docId) {
            navigate(base, { replace: true });
          }
          if (activityDocId && deleteDoc?.id && activityDocId === deleteDoc.id) setActivityDocId(null);
        }}
      />
      <DocumentWorkspaceModal isOpen={workspaceOpen} documentId={docId ?? null} onClose={() => navigate(base, { replace: true })} />
    </div>
  );
}
