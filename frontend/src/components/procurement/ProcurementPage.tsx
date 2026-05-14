import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  ExternalLink,
  Loader2,
  PackageSearch,
  Paperclip,
  Plus,
  Search,
  SearchCode,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { useAuthStore } from '../../store/authStore';
import {
  procurementService,
  type CreateProcurementPayload,
  type ProcurementDocType,
  type ProcurementTransactionRow,
} from '../../services/procurementService';
import { extractApiError } from '../../lib/axios';
import { normalizePortalRole } from '../../lib/roles';
import ProcurementWorkspaceModal from './ProcurementWorkspaceModal';

const STATUSES = [
  { value: '', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'under_review', label: 'Under review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'completed', label: 'Completed' },
];

const DOC_TYPES = [
  { value: '', label: 'All document types' },
  { value: 'PO', label: 'PO' },
  { value: 'GRN', label: 'GRN' },
  { value: 'WB', label: 'WB' },
  { value: 'INV', label: 'INV' },
];

function TableSkeleton() {
  return (
    <div className="animate-pulse space-y-0">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex gap-4 px-6 py-4 border-b border-ultrion-border">
          <div className="h-4 bg-ultrion-bg rounded flex-1" />
          <div className="h-4 bg-ultrion-bg rounded w-24" />
        </div>
      ))}
    </div>
  );
}

function statusBadgeClass(s: string) {
  switch (s) {
    case 'approved':
    case 'completed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'under_review':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'rejected':
      return 'border-red-200 bg-red-50 text-red-800';
    default:
      return 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted';
  }
}

function pipelineBadgeClass(row: ProcurementTransactionRow) {
  const ws = row.workflow_status;
  if (!ws) return 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted';
  if (ws === 'rejected') return 'border-red-200 bg-red-50 text-red-800';
  if (ws === 'completed') return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (ws === 'in_progress' || row.status === 'under_review') return 'border-amber-200 bg-amber-50 text-amber-900';
  return 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted';
}

function pipelineLabel(row: ProcurementTransactionRow) {
  const ws = row.workflow_status;
  if (!ws) return '—';
  if (ws === 'rejected') return 'Rejected';
  if (ws === 'completed') return 'Approved';
  if (ws === 'in_progress' || row.status === 'under_review') return 'Pending review';
  return ws.replace(/_/g, ' ');
}

export default function ProcurementPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { procId } = useParams();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const readOnly = user?.role === 'viewer';
  const procurementBase = location.pathname.startsWith('/admin/') ? '/admin/procurement' : '/employee/procurement';
  const isAdmin = normalizePortalRole(user?.role) === 'admin';

  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [vendor, setVendor] = useState('');
  const [status, setStatus] = useState('');
  const [docType, setDocType] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTxnId, setUploadTxnId] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState<CreateProcurementPayload>({
    vendor_name: '',
    po_number: '',
    invoice_number: '',
    grn_number: '',
    wb_number: '',
    use_workflow: true,
  });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const vendorsQ = useQuery({
    queryKey: ['procurement', 'vendors'],
    queryFn: () => procurementService.listVendors(),
  });

  const listQ = useQuery({
    queryKey: ['procurement', 'list', page, pageSize, debouncedSearch, vendor, status, docType, startDate, endDate],
    queryFn: () =>
      procurementService.list({
        page,
        page_size: pageSize,
        search: debouncedSearch || undefined,
        vendor: vendor || undefined,
        status: status || undefined,
        document_type: docType || undefined,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
      }),
  });

  const createM = useMutation({
    mutationFn: (p: CreateProcurementPayload) => procurementService.create(p),
    onSuccess: async (res) => {
      toast.success('Procurement workspace created');
      setCreateOpen(false);
      setCreateForm({ vendor_name: '', po_number: '', invoice_number: '', grn_number: '', wb_number: '', use_workflow: true });
      await qc.invalidateQueries({ queryKey: ['procurement'] });
      await qc.invalidateQueries({ queryKey: ['workflows'] });
      navigate(`${procurementBase}/${res.transaction.id}`);
    },
    onError: (e) => toast.error(extractApiError(e, 'Create failed')),
  });

  const items = listQ.data?.items ?? [];
  const total = listQ.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const workspaceOpen = Boolean(procId);

  const closeWorkspace = () => {
    navigate(procurementBase, { replace: true });
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setVendor('');
    setStatus('');
    setDocType('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const toggleSelect = (id: string) => {
    setSelected((s) => ({ ...s, [id]: !s[id] }));
  };

  const toggleSelectAll = () => {
    if (items.length === 0) return;
    const allOn = items.every((i) => selected[i.id]);
    const next: Record<string, boolean> = {};
    if (!allOn) items.forEach((i) => (next[i.id] = true));
    setSelected(next);
  };

  const activityLabel = useCallback((ts: string | null | undefined) => {
    if (!ts) return '—';
    try {
      return format(new Date(ts), 'MMM d, yyyy · HH:mm');
    } catch {
      return '—';
    }
  }, []);

  const vendorOptions = vendorsQ.data?.items ?? [];

  return (
    <div className="p-8 flex flex-col h-full overflow-y-auto">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6 mb-8">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight text-ultrion-text-primary">Procurement Operations</h2>
          <p className="text-ultrion-text-secondary mt-1 max-w-2xl">
            Centralized procurement transaction and document intelligence workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!readOnly && (
            <>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="px-5 py-2.5 bg-white border border-ultrion-border text-ultrion-text-primary rounded-xl text-sm font-bold hover:bg-ultrion-bg transition-colors inline-flex items-center gap-2"
                >
                  <Plus size={16} />
                  New transaction
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setUploadTxnId(null);
                  setUploadOpen(true);
                }}
                className="px-6 py-2.5 bg-ultrion-navy text-white rounded-xl text-sm font-bold shadow-sm hover:bg-ultrion-accent transition-colors inline-flex items-center gap-2"
              >
                <PackageSearch size={18} />
                Upload document
              </button>
            </>
          )}
        </div>
      </div>

      <div className="enterprise-card p-5 mb-6">
        <div className="flex flex-col xl:flex-row xl:items-end gap-4 flex-wrap">
          <div className="flex-1 min-w-[200px] max-w-xl">
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Search</label>
            <div className="relative mt-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={16} />
              <input
                value={searchInput}
                onChange={(e) => {
                  setPage(1);
                  setSearchInput(e.target.value);
                }}
                placeholder="Search PO, WB, GRN, Invoice, Vendor..."
                className="w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg pl-10 pr-3 text-sm outline-none focus:border-ultrion-accent"
              />
            </div>
          </div>
          <div className="w-full sm:w-48">
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Vendor</label>
            <select
              value={vendor}
              onChange={(e) => {
                setPage(1);
                setVendor(e.target.value);
              }}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm outline-none focus:border-ultrion-accent"
            >
              <option value="">All vendors</option>
              {vendorOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="w-full sm:w-44">
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Status</label>
            <select
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value);
              }}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
            >
              {STATUSES.map((s) => (
                <option key={s.value || 'all'} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="w-full sm:w-48">
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
              Document type
            </label>
            <select
              value={docType}
              onChange={(e) => {
                setPage(1);
                setDocType(e.target.value);
              }}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
            >
              {DOC_TYPES.map((s) => (
                <option key={s.value || 'all'} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3 w-full sm:w-[280px]">
            <div>
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
                Start date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setPage(1);
                  setStartDate(e.target.value);
                }}
                className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">End date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setPage(1);
                  setEndDate(e.target.value);
                }}
                className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="h-11 px-4 rounded-xl border border-ultrion-border bg-white text-xs font-bold text-ultrion-text-muted hover:text-ultrion-accent self-end"
          >
            Reset
          </button>
        </div>
      </div>

      <div className="enterprise-card overflow-hidden min-h-[420px] flex flex-col">
        <div className="overflow-x-auto flex-1">
          <table className="w-full border-collapse min-w-[1200px]">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={items.length > 0 && items.every((i) => selected[i.id])}
                    onChange={toggleSelectAll}
                    className="rounded border-ultrion-border"
                  />
                </th>
                <th className="table-header">Transaction ID</th>
                <th className="table-header">Vendor</th>
                <th className="table-header">PO</th>
                <th className="table-header">WB</th>
                <th className="table-header">GRN</th>
                <th className="table-header">Invoice</th>
                <th className="table-header">Documents</th>
                <th className="table-header">Workflow stage</th>
                <th className="table-header">Approval</th>
                <th className="table-header">Status</th>
                <th className="table-header">Latest activity</th>
                <th className="table-header text-right">Management</th>
              </tr>
            </thead>
            <tbody>
              {listQ.isLoading && (
                <tr>
                  <td colSpan={13}>
                    <TableSkeleton />
                  </td>
                </tr>
              )}
              {!listQ.isLoading &&
                items.map((row: ProcurementTransactionRow, idx: number) => (
                  <motion.tr
                    key={row.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: idx * 0.02 }}
                    className={['group hover:bg-ultrion-accent/[0.02]', selected[row.id] && 'bg-ultrion-accent/[0.04]']
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <td className="table-cell">
                      <input
                        type="checkbox"
                        checked={!!selected[row.id]}
                        onChange={() => toggleSelect(row.id)}
                        className="rounded border-ultrion-border"
                      />
                    </td>
                    <td className="table-cell font-mono text-xs text-ultrion-accent font-medium">{row.transaction_id}</td>
                    <td className="table-cell font-semibold">{row.vendor_name}</td>
                    <td className="table-cell text-sm text-ultrion-text-secondary">{row.po_number}</td>
                    <td className="table-cell text-sm text-ultrion-text-secondary">{row.wb_number}</td>
                    <td className="table-cell text-sm text-ultrion-text-secondary">{row.grn_number}</td>
                    <td className="table-cell text-sm text-ultrion-text-secondary">{row.invoice_number}</td>
                    <td className="table-cell">
                      <span className="w-7 h-7 rounded-lg bg-ultrion-bg flex items-center justify-center text-xs font-bold border border-ultrion-border">
                        {row.document_count}
                      </span>
                    </td>
                    <td className="table-cell text-xs text-ultrion-text-secondary max-w-[140px] truncate" title={row.workflow_stage ?? ''}>
                      {row.workflow_stage ?? '—'}
                    </td>
                    <td className="table-cell">
                      <span
                        className={[
                          'text-[10px] font-bold px-2 py-1 rounded-md border uppercase tracking-wide',
                          pipelineBadgeClass(row),
                        ].join(' ')}
                      >
                        {pipelineLabel(row)}
                      </span>
                    </td>
                    <td className="table-cell">
                      <span
                        className={[
                          'text-[10px] font-bold px-2 py-1 rounded-md border uppercase tracking-wide',
                          statusBadgeClass(row.status),
                        ].join(' ')}
                      >
                        {row.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="table-cell text-xs text-ultrion-text-secondary">{activityLabel(row.latest_activity)}</td>
                    <td className="table-cell text-right">
                      <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          title="Workspace"
                          onClick={() => navigate(`${procurementBase}/${row.id}`)}
                          className="p-2 text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5 rounded-lg"
                        >
                          <ExternalLink size={16} />
                        </button>
                        {!readOnly && (
                          <button
                            type="button"
                            title="Upload"
                            onClick={() => {
                              setUploadTxnId(row.id);
                              setUploadOpen(true);
                            }}
                            className="p-2 text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5 rounded-lg"
                          >
                            <Paperclip size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                ))}
            </tbody>
          </table>
        </div>
        {!listQ.isLoading && items.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 px-8 text-center border-t border-ultrion-border">
            <div className="w-16 h-16 bg-ultrion-bg rounded-2xl flex items-center justify-center text-ultrion-text-muted mx-auto border border-ultrion-border mb-4">
              <SearchCode size={24} />
            </div>
            <p className="text-sm font-bold text-ultrion-text-primary">No procurement workspaces</p>
            <p className="text-xs text-ultrion-text-muted mt-1 max-w-md">
              Adjust filters or create a transaction to begin document intake.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-5 px-4 py-2 bg-white border border-ultrion-border rounded-xl text-xs font-bold text-ultrion-text-muted hover:text-ultrion-accent"
            >
              Reset filters
            </button>
          </div>
        )}
        <div className="p-4 bg-ultrion-bg/30 border-t border-ultrion-border flex items-center justify-between gap-4">
          <p className="text-[11px] font-bold text-ultrion-text-muted uppercase tracking-widest">
            Page {page} / {totalPages} · {total} total
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || listQ.isLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-2 rounded-xl border border-ultrion-border bg-white text-xs font-bold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages || listQ.isLoading}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-2 rounded-xl border border-ultrion-border bg-white text-xs font-bold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <ProcurementWorkspaceModal
        isOpen={workspaceOpen}
        onClose={closeWorkspace}
        procurementId={procId ?? null}
        readOnly={readOnly}
        canAdminEdit={isAdmin}
        onUploadRequest={
          readOnly
            ? undefined
            : () => {
                if (procId) {
                  setUploadTxnId(procId);
                  setUploadOpen(true);
                }
              }
        }
      />

      <ProcurementUploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        defaultTransactionId={uploadTxnId}
        pickerFallback={items}
        readOnly={readOnly}
      />

      {createOpen && !readOnly && isAdmin && (
        <div className="fixed inset-0 z-[70] bg-ultrion-navy/60 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-ultrion-border flex items-center justify-between">
              <h3 className="text-sm font-bold">New procurement transaction</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-2 text-ultrion-text-muted">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {(['vendor_name', 'po_number', 'wb_number', 'grn_number', 'invoice_number'] as const).map((field) => (
                <div key={field}>
                  <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
                    {field.replace(/_/g, ' ')}
                  </label>
                  <input
                    value={createForm[field]}
                    onChange={(e) => setCreateForm((s) => ({ ...s, [field]: e.target.value }))}
                    className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
                  />
                </div>
              ))}
              <label className="flex items-start gap-3 cursor-pointer select-none rounded-xl border border-ultrion-border bg-ultrion-bg/50 px-4 py-3">
                <input
                  type="checkbox"
                  checked={createForm.use_workflow !== false}
                  onChange={(e) => setCreateForm((s) => ({ ...s, use_workflow: e.target.checked }))}
                  className="mt-0.5 h-4 w-4 rounded border-ultrion-border text-ultrion-accent focus:ring-ultrion-accent"
                />
                <span>
                  <span className="block text-xs font-bold text-ultrion-text-primary">Run approval workflow</span>
                  <span className="block text-[11px] text-ultrion-text-muted mt-0.5 leading-snug">
                    When enabled, the active workflow template starts automatically (on create and when documents are
                    uploaded). Turn off for record-only workspaces without approvals.
                  </span>
                </span>
              </label>
            </div>
            <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-ultrion-text-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={createM.isPending}
                onClick={() => createM.mutate(createForm)}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-40"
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

function ProcurementUploadModal({
  isOpen,
  onClose,
  defaultTransactionId,
  pickerFallback,
  readOnly,
}: {
  isOpen: boolean;
  onClose: () => void;
  defaultTransactionId: string | null;
  pickerFallback: ProcurementTransactionRow[];
  readOnly: boolean;
}) {
  const qc = useQueryClient();
  const [transactionId, setTransactionId] = useState('');
  const [docType, setDocType] = useState<ProcurementDocType>('PO');
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const pickerQ = useQuery({
    queryKey: ['procurement', 'upload-picker', 1, 100],
    queryFn: () => procurementService.list({ page: 1, page_size: 100 }),
    enabled: !readOnly,
    staleTime: 60_000,
    retry: 1,
  });

  const pickerOptions = useMemo(() => {
    const map = new Map<string, ProcurementTransactionRow>();
    for (const t of pickerQ.data?.items ?? []) map.set(t.id, t);
    for (const t of pickerFallback) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    return [...map.values()];
  }, [pickerQ.data?.items, pickerFallback]);

  useEffect(() => {
    if (!isOpen) return;
    setTransactionId(defaultTransactionId ?? '');
    setFile(null);
    setDocType('PO');
  }, [isOpen, defaultTransactionId]);

  const uploadM = useMutation({
    mutationFn: () => {
      if (!transactionId || !file) throw new Error('Missing fields');
      return procurementService.upload(transactionId, docType, file);
    },
    onSuccess: async () => {
      toast.success('Document uploaded');
      await qc.invalidateQueries({ queryKey: ['procurement'] });
      await qc.invalidateQueries({ queryKey: ['workflows'] });
      setFile(null);
      onClose();
    },
    onError: (e) => toast.error(extractApiError(e, 'Upload failed')),
  });

  if (!isOpen || readOnly) return null;

  return (
    <div className="fixed inset-0 z-[80] bg-ultrion-navy/60 backdrop-blur-sm flex items-center justify-center p-6">
      <div className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-ultrion-border">
          <div>
            <h3 className="text-sm font-bold">Upload procurement document</h3>
            <p className="text-[11px] text-ultrion-text-muted mt-0.5">PDF, DOCX, XLSX, PNG, JPG · max 25MB</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-ultrion-text-muted">
            <X size={18} />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
              Transaction
            </label>
            <select
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              disabled={pickerQ.isLoading && pickerOptions.length === 0}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm"
            >
              <option value="">
                {pickerQ.isLoading && pickerOptions.length === 0 ? 'Loading…' : 'Select transaction…'}
              </option>
              {pickerOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.transaction_id} · {t.vendor_name}
                </option>
              ))}
            </select>
            {pickerQ.isError ? (
              <p className="text-[11px] text-red-600 mt-1">{extractApiError(pickerQ.error, 'Load failed')}</p>
            ) : null}
          </div>
          <div>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
              Document type
            </label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as ProcurementDocType)}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
            >
              <option value="PO">PO — Purchase order</option>
              <option value="GRN">GRN — Goods receipt</option>
              <option value="WB">WB — Weighbridge slip</option>
              <option value="INV">INV — Tax invoice</option>
            </select>
          </div>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) setFile(f);
            }}
            className={[
              'rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
              dragOver ? 'border-ultrion-accent bg-ultrion-accent/5' : 'border-ultrion-border bg-ultrion-bg/50',
            ].join(' ')}
          >
            <input type="file" className="hidden" id="proc-upload-input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <label htmlFor="proc-upload-input" className="cursor-pointer flex flex-col items-center gap-3">
              <Upload size={22} className="text-ultrion-accent" />
              <div>
                <p className="text-sm font-semibold">Drag & drop or browse</p>
                <p className="text-xs text-ultrion-text-muted mt-1">Single file</p>
              </div>
            </label>
          </div>
          {file && (
            <div className="flex items-center justify-between text-xs border border-ultrion-border rounded-xl p-3">
              <span className="font-bold truncate">{file.name}</span>
              <button type="button" className="text-red-600 font-bold" onClick={() => setFile(null)}>
                Remove
              </button>
            </div>
          )}
          {uploadM.isPending && (
            <div className="flex items-center gap-2 text-xs text-ultrion-text-muted">
              <Loader2 className="animate-spin" size={16} />
              Uploading…
            </div>
          )}
        </div>
        <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-ultrion-text-muted">
            Cancel
          </button>
          <button
            type="button"
            disabled={uploadM.isPending || !transactionId || !file}
            onClick={() => uploadM.mutate()}
            className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-40"
          >
            Upload
          </button>
        </div>
      </div>
    </div>
  );
}
