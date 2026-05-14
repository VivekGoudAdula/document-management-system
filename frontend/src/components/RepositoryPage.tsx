import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Database,
  ExternalLink,
  Paperclip,
  SearchCode,
  Search,
  Loader2,
  Plus,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { transactionService, type CreateTransactionPayload } from '../services/transactionService';
import { extractApiError } from '../lib/axios';
import DocumentWorkspaceModal from './DocumentWorkspaceModal';
import DocumentUploadModal from './DocumentUploadModal';

const DOC_TYPES = [
  { value: '', label: 'All types' },
  { value: 'pdf', label: 'PDF' },
  { value: 'docx', label: 'DOCX' },
  { value: 'xlsx', label: 'XLSX' },
  { value: 'png', label: 'PNG' },
  { value: 'jpg', label: 'JPG' },
];

function TableSkeleton() {
  return (
    <div className="animate-pulse space-y-0">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex gap-4 px-6 py-4 border-b border-ultrion-border">
          <div className="h-4 bg-ultrion-bg rounded flex-1" />
          <div className="h-4 bg-ultrion-bg rounded w-24" />
          <div className="h-4 bg-ultrion-bg rounded w-24" />
        </div>
      ))}
    </div>
  );
}

export default function RepositoryPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { txnId } = useParams();
  const initialDocId = (location.state as { docId?: string } | null)?.docId ?? null;

  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fileType, setFileType] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTxnId, setUploadTxnId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateTransactionPayload>({
    po_number: '',
    wb_number: '',
    grn_number: '',
    invoice_number: '',
  });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const listQuery = useQuery({
    queryKey: ['transactions', page, pageSize, debouncedSearch, fileType, startDate, endDate],
    queryFn: () =>
      transactionService.list({
        page,
        page_size: pageSize,
        search: debouncedSearch || undefined,
        file_type: fileType || undefined,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
      }),
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateTransactionPayload) => transactionService.create(payload),
    onSuccess: async (res) => {
      toast.success('Transaction created');
      await qc.invalidateQueries({ queryKey: ['transactions'] });
      setCreateOpen(false);
      setCreateForm({
        po_number: '',
        wb_number: '',
        grn_number: '',
        invoice_number: '',
      });
      navigate(`/repository/${res.transaction.id}`, { replace: false });
    },
    onError: (e) => toast.error(extractApiError(e, 'Could not create transaction')),
  });

  const workspaceOpen = Boolean(txnId);

  const closeWorkspace = () => {
    navigate('/repository', { replace: true, state: {} });
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setFileType('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const activityLabel = useMemo(
    () => (ts: string | null | undefined) => {
      if (!ts) return '—';
      try {
        return format(new Date(ts), 'MMM d, yyyy · HH:mm');
      } catch {
        return '—';
      }
    },
    [],
  );

  return (
    <div className="p-8 flex flex-col h-full overflow-y-auto">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6 mb-8">
        <div>
          <h2 className="text-3xl font-semibold tracking-tight text-ultrion-text-primary">
            Document Repository
          </h2>
          <p className="text-ultrion-text-secondary mt-1 max-w-2xl">
            Centralized AI-powered document intelligence workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="px-5 py-2.5 bg-white border border-ultrion-border text-ultrion-text-primary rounded-xl text-sm font-bold hover:bg-ultrion-bg transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <Plus size={16} />
              New transaction
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setUploadTxnId(null);
              setUploadOpen(true);
            }}
            className="px-6 py-2.5 bg-ultrion-navy text-white rounded-xl text-sm font-bold shadow-sm hover:bg-ultrion-accent transition-colors inline-flex items-center gap-2"
          >
            <Database size={18} />
            Upload
          </button>
        </div>
      </div>

      <div className="enterprise-card p-5 mb-6">
        <div className="flex flex-col xl:flex-row xl:items-end gap-4">
          <div className="flex-1 min-w-0">
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
              Search
            </label>
            <div className="relative mt-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={16} />
              <input
                value={searchInput}
                onChange={(e) => {
                  setPage(1);
                  setSearchInput(e.target.value);
                }}
                placeholder="Search by PO, WB, GRN, Invoice..."
                className="w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg pl-10 pr-3 text-sm outline-none focus:border-ultrion-accent"
              />
            </div>
          </div>

          <div className="w-full xl:w-56">
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
              Document type
            </label>
            <select
              value={fileType}
              onChange={(e) => {
                setPage(1);
                setFileType(e.target.value);
              }}
              className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm outline-none focus:border-ultrion-accent"
            >
              {DOC_TYPES.map((t) => (
                <option key={t.value || 'all'} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3 w-full xl:w-[340px]">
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
                className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm outline-none focus:border-ultrion-accent"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
                End date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setPage(1);
                  setEndDate(e.target.value);
                }}
                className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm outline-none focus:border-ultrion-accent"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="h-11 px-4 rounded-xl border border-ultrion-border bg-white text-xs font-bold text-ultrion-text-muted hover:text-ultrion-accent transition-colors"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <div className="enterprise-card overflow-hidden min-h-[420px] flex flex-col">
        <div className="overflow-x-auto flex-1">
          <table className="w-full border-collapse min-w-[1100px]">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header">TXN ID</th>
                <th className="table-header">PO NUMBER</th>
                <th className="table-header">WB NUMBER</th>
                <th className="table-header">GRN NUMBER</th>
                <th className="table-header">INVOICE NUMBER</th>
                <th className="table-header">DOCUMENTS</th>
                <th className="table-header">LATEST ACTIVITY</th>
                <th className="table-header text-right">MANAGEMENT</th>
              </tr>
            </thead>
            <tbody>
              {listQuery.isLoading && (
                <tr>
                  <td colSpan={8}>
                    <TableSkeleton />
                  </td>
                </tr>
              )}

              {!listQuery.isLoading &&
                items.map((txn, idx) => (
                  <motion.tr
                    key={txn.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: idx * 0.02 }}
                    className="group hover:bg-ultrion-accent/[0.02]"
                  >
                    <td className="table-cell font-mono font-medium text-xs text-ultrion-accent">
                      {txn.txn_id}
                    </td>
                    <td className="table-cell font-semibold">{txn.po_number}</td>
                    <td className="table-cell text-ultrion-text-secondary">{txn.wb_number}</td>
                    <td className="table-cell text-ultrion-text-secondary">{txn.grn_number}</td>
                    <td className="table-cell text-ultrion-text-secondary">{txn.invoice_number}</td>
                    <td className="table-cell">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-ultrion-bg flex items-center justify-center text-xs font-bold border border-ultrion-border">
                          {txn.document_count}
                        </span>
                      </div>
                    </td>
                    <td className="table-cell text-xs text-ultrion-text-secondary">
                      {activityLabel(txn.latest_activity)}
                    </td>
                    <td className="table-cell text-right">
                      <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          title="Preview"
                          onClick={() => navigate(`/repository/${txn.id}`)}
                          className="p-2 text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5 rounded-lg transition-colors"
                        >
                          <ExternalLink size={16} />
                        </button>
                        <button
                          type="button"
                          title="Upload"
                          onClick={() => {
                            setUploadTxnId(txn.id);
                            setUploadOpen(true);
                          }}
                          className="p-2 text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5 rounded-lg transition-colors"
                        >
                          <Paperclip size={16} />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                ))}
            </tbody>
          </table>
        </div>

        {!listQuery.isLoading && items.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 px-8 text-center border-t border-ultrion-border">
            <div className="w-16 h-16 bg-ultrion-bg rounded-2xl flex items-center justify-center text-ultrion-text-muted mx-auto border border-ultrion-border mb-4">
              <SearchCode size={24} />
            </div>
            <p className="text-sm font-bold text-ultrion-text-primary">No transactions found</p>
            <p className="text-xs text-ultrion-text-muted mt-1 max-w-md">
              Adjust filters or create a transaction to start indexing documents.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-5 px-4 py-2 bg-white border border-ultrion-border rounded-xl text-xs font-bold text-ultrion-text-muted hover:text-ultrion-accent transition-colors"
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
              disabled={page <= 1 || listQuery.isLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-2 rounded-xl border border-ultrion-border bg-white text-xs font-bold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages || listQuery.isLoading}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-2 rounded-xl border border-ultrion-border bg-white text-xs font-bold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {listQuery.isFetching && !listQuery.isLoading && (
        <div className="fixed bottom-6 right-6 z-40">
          <div className="enterprise-card px-4 py-2 flex items-center gap-2 text-xs text-ultrion-text-muted">
            <Loader2 className="animate-spin" size={14} />
            Refreshing…
          </div>
        </div>
      )}

      <DocumentWorkspaceModal
        isOpen={workspaceOpen}
        onClose={closeWorkspace}
        transactionId={txnId ?? null}
        initialDocumentId={initialDocId}
        onUploadRequest={() => {
          setUploadTxnId(txnId ?? null);
          setUploadOpen(true);
        }}
      />

      <DocumentUploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        defaultTransactionId={uploadTxnId}
        pickerFallback={items}
      />

      {createOpen && (
        <div className="fixed inset-0 z-[70] bg-ultrion-navy/60 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-ultrion-border">
              <div>
                <h3 className="text-sm font-bold text-ultrion-text-primary">New transaction</h3>
                <p className="text-[11px] text-ultrion-text-muted mt-0.5">
                  A TXN id will be generated from the PO reference.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-2 rounded-xl text-ultrion-text-muted hover:bg-ultrion-bg"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {(['po_number', 'wb_number', 'grn_number', 'invoice_number'] as const).map((field) => (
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
            </div>
            <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-ultrion-text-muted hover:bg-white border border-transparent hover:border-ultrion-border"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={createMutation.isPending}
                onClick={() => createMutation.mutate(createForm)}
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
