import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Maximize2,
  Minimize2,
  Download,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  FileText,
  Clock,
  Layers,
  GitBranch,
  Loader2,
  Image as ImageIcon,
  Trash2,
  Sparkles,
  Shield,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pdfjs, Document, Page } from 'react-pdf';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { cn } from '../../lib/utils';
import {
  procurementService,
  type ProcurementDocType,
  type ProcurementDocumentMeta,
  type ProcurementStatus,
} from '../../services/procurementService';
import type { WorkflowHistoryResponse } from '../../services/workflowService';
import { extractApiError } from '../../lib/axios';
import { auditService } from '../../services/auditService';

import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const DOC_TABS: ProcurementDocType[] = ['PO', 'WB', 'GRN', 'INV'];

interface ProcurementWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  procurementId: string | null;
  readOnly: boolean;
  /** Status transitions and document deletion (admin portal only). */
  canAdminEdit?: boolean;
  onUploadRequest?: () => void;
}

export default function ProcurementWorkspaceModal({
  isOpen,
  onClose,
  procurementId,
  readOnly,
  canAdminEdit = false,
  onUploadRequest,
}: ProcurementWorkspaceModalProps) {
  const qc = useQueryClient();
  const [typeTab, setTypeTab] = useState<ProcurementDocType>('PO');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const blobRef = useRef<string | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const [viewerWidth, setViewerWidth] = useState(720);

  const auditTimelineQ = useQuery({
    queryKey: ['audit', 'timeline', procurementId],
    queryFn: () => auditService.getTimeline(procurementId as string),
    enabled: isOpen && Boolean(procurementId),
  });

  const detailQuery = useQuery({
    queryKey: ['procurement', procurementId],
    queryFn: () => procurementService.getById(procurementId as string),
    enabled: isOpen && !!procurementId,
  });

  const txn = detailQuery.data?.transaction;
  const wf = detailQuery.data?.workflow as WorkflowHistoryResponse | undefined;
  const byType = detailQuery.data?.documents_by_type ?? {};
  const docsInTab = useMemo(() => byType[typeTab] ?? [], [byType, typeTab]);
  const docKey = docsInTab.map((d) => d.id).join('|');

  useEffect(() => {
    if (!isOpen || !procurementId) return;
    setSelectedDocId((prev) => {
      const list = byType[typeTab] ?? [];
      if (list.length === 0) return null;
      if (prev && list.some((d) => d.id === prev)) return prev;
      return list[0].id;
    });
  }, [isOpen, procurementId, typeTab, docKey, byType]);

  useEffect(() => {
    setPage(1);
    setNumPages(0);
  }, [selectedDocId]);

  useEffect(() => {
    if (!viewerRef.current) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 720;
      setViewerWidth(Math.max(320, Math.min(w - 32, 900)));
    });
    ro.observe(viewerRef.current);
    return () => ro.disconnect();
  }, [isOpen]);

  const selected = useMemo(
    () => docsInTab.find((d) => d.id === selectedDocId) ?? null,
    [docsInTab, selectedDocId],
  );

  useEffect(() => {
    if (blobRef.current) {
      URL.revokeObjectURL(blobRef.current);
      blobRef.current = null;
    }
    setBlobUrl(null);
    if (!isOpen || !selectedDocId || !selected) return undefined;
    let cancelled = false;
    procurementService.fetchPreviewBlob(selectedDocId).then((blob) => {
      if (cancelled) return;
      const url = URL.createObjectURL(blob);
      blobRef.current = url;
      setBlobUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedDocId, selected]);

  useEffect(() => {
    return () => {
      if (blobRef.current) {
        URL.revokeObjectURL(blobRef.current);
        blobRef.current = null;
      }
    };
  }, []);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => procurementService.deleteDocument(id),
    onSuccess: async () => {
      toast.success('Document removed');
      await qc.invalidateQueries({ queryKey: ['procurement', procurementId] });
      await qc.invalidateQueries({ queryKey: ['procurement', 'list'] });
      await qc.invalidateQueries({ queryKey: ['workflows'] });
      setSelectedDocId(null);
    },
    onError: (e) => toast.error(extractApiError(e, 'Delete failed')),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ProcurementStatus }) =>
      procurementService.updateStatus(id, status),
    onSuccess: async () => {
      toast.success('Status updated');
      await qc.invalidateQueries({ queryKey: ['procurement', procurementId] });
      await qc.invalidateQueries({ queryKey: ['procurement', 'list'] });
      await qc.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const canPdf = selected?.mime_type?.includes('pdf') || selected?.file_name?.toLowerCase().endsWith('.pdf');
  const canImage =
    selected?.mime_type?.startsWith('image/') ||
    /\.(png|jpe?g)$/i.test(selected?.file_name ?? '');

  if (!isOpen || !procurementId) return null;

  const headerLabel = selected?.original_name ?? 'Procurement workspace';

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className={cn(
          'fixed inset-0 z-50 bg-ultrion-navy/85 backdrop-blur-sm flex items-stretch justify-center p-0 md:p-4',
          isFullscreen && 'p-0',
        )}
      >
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className={cn(
            'bg-white w-full h-full md:max-h-[calc(100vh-2rem)] md:rounded-2xl shadow-2xl flex flex-col overflow-hidden md:max-w-[1600px]',
            isFullscreen && 'max-w-none rounded-none md:max-h-none',
          )}
        >
          <header className="h-14 border-b border-ultrion-border flex items-center justify-between px-4 md:px-6 bg-white shrink-0 gap-4">
            <div className="flex items-center gap-4 min-w-0 flex-1">
              <div className="w-8 h-8 bg-ultrion-accent/10 rounded-lg flex items-center justify-center text-ultrion-accent shrink-0">
                <FileText size={18} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-ultrion-text-primary truncate">{headerLabel}</h2>
                <p className="text-[10px] text-ultrion-text-muted font-bold uppercase tracking-wider truncate">
                  {txn?.transaction_id ?? '—'} · {txn?.vendor_name ?? ''}
                </p>
              </div>
              <div className="hidden lg:flex items-center gap-1 ml-4 border-l border-ultrion-border pl-4">
                {DOC_TABS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeTab(t)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors',
                      typeTab === t
                        ? 'bg-ultrion-navy text-white'
                        : 'text-ultrion-text-muted hover:bg-ultrion-bg',
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {canPdf && (
                <div className="hidden sm:flex items-center gap-1 bg-ultrion-bg p-1 rounded-lg">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 hover:bg-white rounded-md text-ultrion-text-muted disabled:opacity-30"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-[10px] font-bold px-2 text-ultrion-text-muted uppercase">
                    {numPages ? page : '—'} / {numPages || '—'}
                  </span>
                  <button
                    type="button"
                    disabled={!numPages || page >= numPages}
                    onClick={() => setPage((p) => (numPages ? Math.min(numPages, p + 1) : p))}
                    className="p-1.5 hover:bg-white rounded-md text-ultrion-text-muted disabled:opacity-30"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
              {canPdf && (
                <div className="hidden sm:flex items-center gap-1 border-r border-ultrion-border pr-3 mr-1">
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.max(0.6, +(s - 0.1).toFixed(2)))}
                    className="p-2 text-ultrion-text-muted hover:text-ultrion-accent"
                  >
                    <ZoomOut size={18} />
                  </button>
                  <span className="text-xs font-bold text-ultrion-text-muted w-10 text-center">
                    {Math.round(scale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.min(2, +(s + 0.1).toFixed(2)))}
                    className="p-2 text-ultrion-text-muted hover:text-ultrion-accent"
                  >
                    <ZoomIn size={18} />
                  </button>
                </div>
              )}
              {selected && (
                <button
                  type="button"
                  onClick={() => procurementService.download(selected.id, selected.original_name)}
                  className="p-2 text-ultrion-text-muted hover:bg-ultrion-bg rounded-xl"
                  title="Download"
                >
                  <Download size={20} />
                </button>
              )}
              {!readOnly && onUploadRequest && (
                <button
                  type="button"
                  onClick={onUploadRequest}
                  className="hidden sm:inline px-3 py-2 rounded-xl bg-ultrion-navy text-white text-[10px] font-bold uppercase tracking-wider"
                >
                  Upload
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsFullscreen((v) => !v)}
                className="p-2 text-ultrion-text-muted hover:bg-ultrion-bg rounded-xl"
              >
                {isFullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
              </button>
              <button type="button" onClick={onClose} className="p-2 text-ultrion-text-muted hover:bg-red-50 rounded-xl">
                <X size={20} />
              </button>
            </div>
          </header>

          <div className="lg:hidden flex gap-1 px-4 py-2 border-b border-ultrion-border bg-ultrion-bg/40 overflow-x-auto">
            {DOC_TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeTab(t)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase shrink-0',
                  typeTab === t ? 'bg-ultrion-navy text-white' : 'bg-white border border-ultrion-border text-ultrion-text-muted',
                )}
              >
                {t}
              </button>
            ))}
          </div>

          <main className="flex-1 flex overflow-hidden min-h-0">
            <div
              ref={viewerRef}
              className="flex-1 bg-slate-100 flex items-start justify-center overflow-auto p-4 md:p-8 min-w-0"
            >
              {detailQuery.isLoading && (
                <div className="flex items-center gap-2 text-sm text-ultrion-text-muted py-20">
                  <Loader2 className="animate-spin" size={18} />
                  Loading…
                </div>
              )}
              {!detailQuery.isLoading && selected && canPdf && blobUrl && (
                <div className="bg-white shadow-xl rounded-sm border border-slate-200">
                  <Document
                    file={blobUrl}
                    loading={
                      <div className="flex items-center gap-2 text-xs text-ultrion-text-muted p-10">
                        <Loader2 className="animate-spin" size={16} />
                        Rendering PDF…
                      </div>
                    }
                    onLoadSuccess={({ numPages: n }) => {
                      setNumPages(n);
                      setPage(1);
                    }}
                    onLoadError={() => toast.error('Could not load PDF')}
                  >
                    <Page pageNumber={page} width={viewerWidth * scale} renderAnnotationLayer renderTextLayer />
                  </Document>
                </div>
              )}
              {!detailQuery.isLoading && selected && canImage && blobUrl && (
                <img
                  src={blobUrl}
                  alt={selected.original_name}
                  className="max-w-full max-h-[calc(100vh-220px)] object-contain shadow-xl border border-slate-200 rounded-sm bg-white"
                />
              )}
              {!detailQuery.isLoading && selected && !canPdf && !canImage && (
                <div className="max-w-md text-center space-y-4 py-16 px-8">
                  <p className="text-sm font-semibold">Preview not available</p>
                  <button
                    type="button"
                    onClick={() => procurementService.download(selected.id, selected.original_name)}
                    className="px-5 py-2.5 rounded-xl bg-ultrion-navy text-white text-xs font-bold"
                  >
                    Download
                  </button>
                </div>
              )}
              {!detailQuery.isLoading && !selected && (
                <div className="text-sm text-ultrion-text-muted py-20 text-center px-6">
                  No {typeTab} documents in this workspace yet.
                </div>
              )}
            </div>

            <aside className="w-full max-w-[340px] border-t lg:border-t-0 lg:border-l border-ultrion-border flex flex-col bg-white shrink-0 overflow-hidden">
              <div className="p-4 border-b border-ultrion-border space-y-4 overflow-y-auto max-h-[40vh] lg:max-h-none flex-1">
                <section>
                  <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-3">
                    Transaction details
                  </h4>
                  {txn && (
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="text-ultrion-text-muted">ID</span>
                        <span className="font-mono font-semibold text-ultrion-accent">{txn.transaction_id}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-ultrion-text-muted">Vendor</span>
                        <span className="font-semibold text-right">{txn.vendor_name}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-ultrion-text-muted">Status</span>
                        {readOnly || !canAdminEdit ? (
                          <span className="font-bold uppercase text-[10px]">{txn.status.replace(/_/g, ' ')}</span>
                        ) : (
                          <select
                            value={txn.status}
                            onChange={(e) =>
                              statusMutation.mutate({
                                id: txn.id,
                                status: e.target.value as ProcurementStatus,
                              })
                            }
                            className="text-[10px] font-bold uppercase border border-ultrion-border rounded-lg px-2 py-1 bg-ultrion-bg"
                          >
                            {(['pending', 'under_review', 'approved', 'rejected', 'completed'] as const).map((s) => (
                              <option key={s} value={s}>
                                {s.replace(/_/g, ' ')}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-ultrion-text-muted">Created</span>
                        <span className="text-ultrion-text-secondary">
                          {txn.created_at ? format(new Date(txn.created_at), 'MMM d, yyyy HH:mm') : '—'}
                        </span>
                      </div>
                    </div>
                  )}
                </section>

                <section>
                  <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-3 flex items-center gap-2">
                    <GitBranch size={12} /> Workflow timeline
                  </h4>
                  <WorkspaceWorkflowPanel txn={txn} wf={wf} />
                </section>

                <section>
                  <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-3 flex items-center gap-2">
                    <Shield size={12} /> Governance timeline
                  </h4>
                  {auditTimelineQ.isLoading && (
                    <p className="text-[11px] text-ultrion-text-muted flex items-center gap-2">
                      <Loader2 className="animate-spin" size={14} />
                      Loading audit trail…
                    </p>
                  )}
                  {!auditTimelineQ.isLoading && (auditTimelineQ.data?.items?.length ?? 0) === 0 && (
                    <p className="text-[11px] text-ultrion-text-muted">No governance events indexed for this transaction yet.</p>
                  )}
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {(auditTimelineQ.data?.items ?? []).slice(-12).map((ev, idx) => (
                      <div key={idx} className="rounded-lg border border-ultrion-border bg-ultrion-bg/40 px-2 py-1.5 text-[10px]">
                        <div className="flex justify-between gap-2">
                          <span className="font-bold text-ultrion-text-primary truncate">{ev.label}</span>
                          <span className="text-ultrion-text-muted shrink-0 uppercase">{ev.source}</span>
                        </div>
                        <p className="text-[9px] text-ultrion-text-muted mt-0.5">
                          {ev.timestamp ? format(new Date(ev.timestamp), 'MMM d HH:mm') : '—'}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-3 flex items-center gap-2">
                    <Layers size={12} /> Document explorer
                  </h4>
                  <div className="space-y-4">
                    {(['PO', 'GRN', 'WB', 'INV'] as const).map((label) => {
                      const group = byType[label] ?? [];
                      if (group.length === 0) return null;
                      const titles: Record<string, string> = {
                        PO: 'Purchase orders',
                        GRN: 'GRNs',
                        WB: 'Weighbridge slips',
                        INV: 'Tax invoices',
                      };
                      return (
                        <div key={label}>
                          <p className="text-[10px] font-bold text-ultrion-text-muted uppercase mb-2">{titles[label]}</p>
                          <ul className="space-y-1">
                            {group.map((d: ProcurementDocumentMeta) => (
                              <li key={d.id}>
                                <div
                                  className={cn(
                                    'flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[11px]',
                                    selectedDocId === d.id ? 'bg-ultrion-accent/10 border border-ultrion-accent/30' : 'hover:bg-ultrion-bg',
                                  )}
                                >
                                  <button
                                    type="button"
                                    className="truncate text-left font-medium flex-1 min-w-0"
                                    onClick={() => {
                                      setTypeTab(label);
                                      setSelectedDocId(d.id);
                                    }}
                                  >
                                    {d.original_name}
                                  </button>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      className="p-1 text-ultrion-text-muted hover:text-ultrion-accent"
                                      title="Download"
                                      onClick={() => procurementService.download(d.id, d.original_name)}
                                    >
                                      <Download size={14} />
                                    </button>
                                    {!readOnly && canAdminEdit && (
                                      <button
                                        type="button"
                                        className="p-1 text-ultrion-text-muted hover:text-red-600"
                                        title="Delete"
                                        onClick={() => {
                                          if (confirm('Remove this document?')) deleteMutation.mutate(d.id);
                                        }}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              <div className="p-4 border-t border-ultrion-border bg-ultrion-bg/40 space-y-2 shrink-0">
                <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-2">
                  Quick metadata
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-ultrion-border bg-white p-3">
                    <p className="text-[9px] font-bold text-ultrion-text-muted uppercase">Total docs</p>
                    <p className="text-lg font-bold tabular-nums">
                      {(detailQuery.data?.documents ?? []).length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-ultrion-border bg-white p-3">
                    <p className="text-[9px] font-bold text-ultrion-text-muted uppercase">AI status</p>
                    <p className="text-xs font-bold flex items-center gap-1 mt-1">
                      <Sparkles size={12} className="text-ultrion-accent" />
                      {(detailQuery.data?.documents ?? []).some((d) => d.ai_processed) ? 'Processing' : 'Queued'}
                    </p>
                  </div>
                </div>
                <div className="rounded-xl border border-ultrion-border bg-white p-3 flex items-center gap-2">
                  <Clock size={14} className="text-ultrion-text-muted shrink-0" />
                  <div>
                    <p className="text-[9px] font-bold text-ultrion-text-muted uppercase">Latest activity</p>
                    <p className="text-xs font-semibold">
                      {txn?.latest_activity
                        ? format(new Date(txn.latest_activity), 'MMM d, yyyy HH:mm')
                        : '—'}
                    </p>
                  </div>
                </div>
              </div>
            </aside>
          </main>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

function WorkspaceWorkflowPanel({
  txn,
  wf,
}: {
  txn: { created_at?: string | null; transaction_id?: string; workflow_enabled?: boolean } | undefined;
  wf: WorkflowHistoryResponse | undefined;
}) {
  if (!wf?.instance) {
    if (txn?.workflow_enabled === false) {
      return (
        <p className="text-[11px] text-ultrion-text-muted leading-relaxed">
          This workspace was created without an approval workflow. Documents are stored for reference only; no pipeline
          tasks are generated.
        </p>
      );
    }
    return (
      <p className="text-[11px] text-ultrion-text-muted leading-relaxed">
        No active workflow yet. When workflow is enabled for this transaction, a workflow starts automatically on create
        or document upload (requires an active template).
      </p>
    );
  }

  const events = [...(wf.instance.events ?? [])].sort((a, b) => {
    const ta = a.at ? new Date(a.at).getTime() : 0;
    const tb = b.at ? new Date(b.at).getTime() : 0;
    return ta - tb;
  });

  return (
    <div className="space-y-3 max-h-52 overflow-y-auto pr-1">
      <div className="rounded-lg border border-ultrion-border bg-ultrion-bg/50 px-3 py-2 text-[10px] flex justify-between gap-2">
        <span className="text-ultrion-text-muted font-bold uppercase tracking-wide">Pipeline</span>
        <span className="font-bold text-ultrion-text-primary">{wf.instance.status.replace(/_/g, ' ')}</span>
      </div>
      {txn?.created_at && (
        <div className="relative pl-4 border-l border-ultrion-border">
          <span className="absolute -left-[3px] top-1.5 w-1.5 h-1.5 rounded-full bg-ultrion-accent" />
          <p className="text-[10px] font-bold text-ultrion-text-primary">Upload / workspace</p>
          <p className="text-[9px] text-ultrion-text-muted">{format(new Date(txn.created_at), 'MMM d, yyyy HH:mm')}</p>
        </div>
      )}
      {events.map((ev, idx) => (
        <div key={idx} className="relative pl-4 border-l border-ultrion-border">
          <span className="absolute -left-[3px] top-1.5 w-1.5 h-1.5 rounded-full bg-ultrion-navy" />
          <p className="text-[10px] font-bold text-ultrion-text-primary">{ev.action.replace(/_/g, ' ')}</p>
          <p className="text-[9px] text-ultrion-text-muted">
            {ev.at ? format(new Date(ev.at), 'MMM d, yyyy HH:mm') : '—'}
            {ev.stage_name ? ` · ${ev.stage_name}` : ''}
          </p>
          {ev.comment ? <p className="text-[10px] text-ultrion-text-secondary mt-1 italic">&ldquo;{ev.comment}&rdquo;</p> : null}
        </div>
      ))}
      {(wf.tasks ?? []).length > 0 && (
        <div className="pt-2 border-t border-ultrion-border">
          <p className="text-[9px] font-bold text-ultrion-text-muted uppercase mb-2">Tasks</p>
          <ul className="space-y-1.5">
            {wf.tasks.map((t) => (
              <li key={t.id} className="text-[10px] flex justify-between gap-2">
                <span className="text-ultrion-text-secondary truncate">{t.stage_name}</span>
                <span className="font-bold uppercase shrink-0">{t.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
