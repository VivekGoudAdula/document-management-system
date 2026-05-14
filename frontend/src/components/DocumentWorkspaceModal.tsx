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
  Info,
  Layers,
  Sparkles,
  Search,
  Plus,
  Trash2,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pdfjs, Document, Page } from 'react-pdf';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { transactionService, type DocumentMeta } from '../services/transactionService';
import { documentService } from '../services/documentService';
import { extractApiError } from '../lib/axios';
import { format } from 'date-fns';

import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

interface DocumentWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactionId: string | null;
  initialDocumentId?: string | null;
  onUploadRequest?: () => void;
}

export default function DocumentWorkspaceModal({
  isOpen,
  onClose,
  transactionId,
  initialDocumentId,
  onUploadRequest,
}: DocumentWorkspaceModalProps) {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<'details' | 'insights' | 'docs'>('details');
  const [page, setPage] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [docSearch, setDocSearch] = useState('');
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const blobRef = useRef<string | null>(null);
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const [viewerWidth, setViewerWidth] = useState(720);

  const detailQuery = useQuery({
    queryKey: ['transaction', transactionId],
    queryFn: () => transactionService.get(transactionId as string),
    enabled: isOpen && !!transactionId,
  });

  const documents = detailQuery.data?.documents;
  const txn = detailQuery.data?.transaction;
  const docKey = documents?.map((d) => d.id).join('|') ?? '';

  useEffect(() => {
    if (!isOpen || !transactionId || !documents?.length) return;
    setSelectedDocId((prev) => {
      if (prev && documents.some((d) => d.id === prev)) return prev;
      const preferred =
        documents.find((d) => d.id === initialDocumentId) ??
        documents.find((d) => d.file_type === 'pdf') ??
        documents[0];
      return preferred.id;
    });
  }, [isOpen, transactionId, docKey, initialDocumentId, documents]);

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
    () => documents?.find((d) => d.id === selectedDocId) ?? null,
    [documents, selectedDocId],
  );

  useEffect(() => {
    if (blobRef.current) {
      URL.revokeObjectURL(blobRef.current);
      blobRef.current = null;
    }
    setBlobUrl(null);
    if (!isOpen || !selectedDocId || !selected) {
      return undefined;
    }
    let cancelled = false;
    documentService.fetchPreviewBlob(selectedDocId).then((blob) => {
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
    mutationFn: (id: string) => documentService.delete(id),
    onSuccess: async () => {
      toast.success('Document removed');
      await qc.invalidateQueries({ queryKey: ['transaction', transactionId] });
      await qc.invalidateQueries({ queryKey: ['transactions'] });
      setSelectedDocId(null);
    },
    onError: (e) => toast.error(extractApiError(e, 'Delete failed')),
  });

  const filteredDocs = useMemo(() => {
    const list = documents ?? [];
    const q = docSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((d) => d.original_name.toLowerCase().includes(q));
  }, [documents, docSearch]);

  const canPdf = selected?.file_type === 'pdf';
  const canImage = selected?.file_type === 'png' || selected?.file_type === 'jpg';

  if (!isOpen || !transactionId) return null;

  const title = selected?.original_name ?? 'Workspace';
  const headerTxn = txn?.txn_id ?? '—';

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className={cn(
          'fixed inset-0 z-50 bg-ultrion-navy/80 backdrop-blur-sm flex items-center justify-center p-4 md:p-8',
          isFullscreen && 'p-0',
        )}
      >
        <motion.div
          initial={{ scale: 0.98, opacity: 0, y: 16 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.98, opacity: 0, y: 16 }}
          className={cn(
            'bg-white w-full h-full rounded-[24px] shadow-2xl flex flex-col overflow-hidden max-w-[1440px]',
            isFullscreen && 'max-w-none rounded-none',
          )}
        >
          <header className="h-[64px] border-b border-ultrion-border flex items-center justify-between px-6 bg-white shrink-0">
            <div className="flex items-center gap-6 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 bg-ultrion-accent/10 rounded-lg flex items-center justify-center text-ultrion-accent shrink-0">
                  <FileText size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-ultrion-text-primary truncate">{title}</h2>
                  <p className="text-[10px] text-ultrion-text-muted font-medium uppercase tracking-wider truncate">
                    {headerTxn} · Workspace
                  </p>
                </div>
              </div>

              {canPdf && (
                <div className="hidden sm:flex items-center gap-1 bg-ultrion-bg p-1 rounded-lg shrink-0">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 hover:bg-white rounded-md transition-all text-ultrion-text-muted hover:text-ultrion-accent disabled:opacity-30"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-[10px] font-bold px-2 text-ultrion-text-muted uppercase">
                    Page {numPages ? page : '—'} / {numPages || '—'}
                  </span>
                  <button
                    type="button"
                    disabled={!numPages || page >= numPages}
                    onClick={() => setPage((p) => (numPages ? Math.min(numPages, p + 1) : p))}
                    className="p-1.5 hover:bg-white rounded-md transition-all text-ultrion-text-muted hover:text-ultrion-accent disabled:opacity-30"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {canPdf && (
                <div className="flex items-center gap-2 mr-2 border-r border-ultrion-border pr-6">
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.max(0.6, +(s - 0.1).toFixed(2)))}
                    className="p-2 text-ultrion-text-muted hover:text-ultrion-accent transition-colors"
                  >
                    <ZoomOut size={18} />
                  </button>
                  <span className="text-xs font-bold text-ultrion-text-muted w-12 text-center">
                    {Math.round(scale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.min(2, +(s + 0.1).toFixed(2)))}
                    className="p-2 text-ultrion-text-muted hover:text-ultrion-accent transition-colors"
                  >
                    <ZoomIn size={18} />
                  </button>
                </div>
              )}
              {selected && (
                <button
                  type="button"
                  onClick={() => documentService.download(selected.id, selected.original_name)}
                  className="p-2.5 text-ultrion-text-muted hover:bg-ultrion-bg rounded-xl transition-colors"
                  title="Download"
                >
                  <Download size={20} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsFullscreen((v) => !v)}
                className="p-2.5 text-ultrion-text-muted hover:bg-ultrion-bg rounded-xl transition-colors"
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              >
                {isFullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
              </button>
              <div className="w-[1px] h-6 bg-ultrion-border mx-1" />
              <button
                type="button"
                onClick={onClose}
                className="p-2.5 text-ultrion-text-muted hover:bg-red-50 hover:text-red-500 rounded-xl transition-colors"
              >
                <X size={20} />
              </button>
            </div>
          </header>

          <main className="flex-1 flex overflow-hidden">
            <div
              ref={viewerRef}
              className="flex-1 bg-slate-100 flex items-start justify-center overflow-auto p-8 relative group"
            >
              {detailQuery.isLoading && (
                <div className="flex items-center gap-2 text-sm text-ultrion-text-muted py-20">
                  <Loader2 className="animate-spin" size={18} />
                  Loading workspace…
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
                    onLoadError={() => toast.error('Could not load PDF preview')}
                  >
                    <Page pageNumber={page} width={viewerWidth * scale} renderAnnotationLayer renderTextLayer />
                  </Document>
                </div>
              )}

              {!detailQuery.isLoading && selected && canImage && blobUrl && (
                <img
                  src={blobUrl}
                  alt={selected.original_name}
                  className="max-w-full max-h-[calc(100vh-180px)] object-contain shadow-xl border border-slate-200 rounded-sm bg-white"
                />
              )}

              {!detailQuery.isLoading && selected && !canPdf && !canImage && (
                <div className="max-w-md text-center space-y-4 py-16 px-8">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-white border border-ultrion-border flex items-center justify-center text-ultrion-text-muted">
                    <ImageIcon size={26} />
                  </div>
                  <p className="text-sm font-semibold text-ultrion-text-primary">Preview not available</p>
                  <p className="text-xs text-ultrion-text-muted leading-relaxed">
                    This file type is best opened in its native application. Download to view locally.
                  </p>
                  <button
                    type="button"
                    onClick={() => documentService.download(selected.id, selected.original_name)}
                    className="px-5 py-2.5 rounded-xl bg-ultrion-navy text-white text-xs font-bold"
                  >
                    Download
                  </button>
                </div>
              )}

              {!detailQuery.isLoading && !selected && (
                <div className="text-sm text-ultrion-text-muted py-20">No documents attached yet.</div>
              )}
            </div>

            <div className="w-[380px] border-l border-ultrion-border flex flex-col bg-white shrink-0 shadow-[-10px_0_30px_rgba(0,0,0,0.02)]">
              <div className="p-4 border-b border-ultrion-border flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('details')}
                  className={cn(
                    'flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all',
                    activeTab === 'details'
                      ? 'bg-ultrion-bg text-ultrion-text-primary border border-ultrion-border'
                      : 'text-ultrion-text-muted hover:text-ultrion-text-primary',
                  )}
                >
                  <Info size={14} /> Details
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('insights')}
                  className={cn(
                    'flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all',
                    activeTab === 'insights'
                      ? 'bg-ultrion-bg text-ultrion-text-primary border border-ultrion-border'
                      : 'text-ultrion-text-muted hover:text-ultrion-text-primary',
                  )}
                >
                  <Sparkles size={14} /> AI
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('docs')}
                  className={cn(
                    'flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all',
                    activeTab === 'docs'
                      ? 'bg-ultrion-bg text-ultrion-text-primary border border-ultrion-border'
                      : 'text-ultrion-text-muted hover:text-ultrion-text-primary',
                  )}
                >
                  <Layers size={14} /> Explorer
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-8">
                {activeTab === 'details' && txn && (
                  <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <section>
                      <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">
                        Transaction
                      </h4>
                      <div className="space-y-3">
                        {[
                          ['TXN ID', txn.txn_id],
                          ['PO', txn.po_number],
                          ['WB', txn.wb_number],
                          ['GRN', txn.grn_number],
                          ['Invoice', txn.invoice_number],
                        ].map(([k, v]) => (
                          <div key={k} className="flex items-center justify-between gap-3">
                            <span className="text-xs text-ultrion-text-muted">{k}</span>
                            <span className="text-xs font-semibold text-ultrion-text-primary text-right">{v}</span>
                          </div>
                        ))}
                      </div>
                    </section>
                    <section>
                      <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">
                        Timestamps
                      </h4>
                      <div className="p-4 bg-ultrion-bg border border-ultrion-border rounded-xl space-y-3">
                        <div className="flex items-start gap-3">
                          <Clock size={14} className="text-ultrion-text-muted mt-0.5" />
                          <div>
                            <p className="text-[10px] text-ultrion-text-muted font-bold uppercase tracking-wider">
                              Created
                            </p>
                            <p className="text-xs font-semibold">
                              {txn.created_at
                                ? format(new Date(txn.created_at), 'MMM d, yyyy · HH:mm')
                                : '—'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-3">
                          <Clock size={14} className="text-ultrion-text-muted mt-0.5" />
                          <div>
                            <p className="text-[10px] text-ultrion-text-muted font-bold uppercase tracking-wider">
                              Updated
                            </p>
                            <p className="text-xs font-semibold">
                              {txn.updated_at
                                ? format(new Date(txn.updated_at), 'MMM d, yyyy · HH:mm')
                                : '—'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>
                )}

                {activeTab === 'insights' && (
                  <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <section>
                      <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">
                        Document summary
                      </h4>
                      <div className="p-4 bg-ultrion-accent/5 border border-ultrion-accent/10 rounded-xl">
                        <p className="text-xs leading-relaxed text-ultrion-text-primary font-medium">
                          {selected?.ai_summary?.trim()
                            ? selected.ai_summary
                            : 'No AI summary yet. Uploads will be enriched as the intelligence layer is connected.'}
                        </p>
                      </div>
                    </section>
                  </div>
                )}

                {activeTab === 'docs' && (
                  <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <div className="relative">
                      <Search
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted"
                        size={14}
                      />
                      <input
                        type="text"
                        value={docSearch}
                        onChange={(e) => setDocSearch(e.target.value)}
                        placeholder="Filter attachments…"
                        className="w-full pl-9 pr-4 py-2 bg-ultrion-bg border border-ultrion-border rounded-lg text-[11px] outline-none focus:border-ultrion-accent transition-colors"
                      />
                    </div>
                    <section>
                      <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">
                        Attached documents ({documents?.length ?? 0})
                      </h4>
                      <div className="space-y-3">
                        {filteredDocs.map((d: DocumentMeta) => (
                          <div
                            key={d.id}
                            className={cn(
                              'p-3 border rounded-xl transition-all group flex items-center justify-between',
                              d.id === selectedDocId
                                ? 'border-ultrion-accent bg-ultrion-accent/5'
                                : 'border-ultrion-border hover:bg-ultrion-bg',
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedDocId(d.id)}
                              className="flex items-center gap-3 min-w-0 text-left"
                            >
                              <div className="w-8 h-8 rounded-lg bg-ultrion-bg flex items-center justify-center text-ultrion-text-muted group-hover:bg-white transition-colors shrink-0">
                                <FileText size={16} />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-ultrion-text-primary truncate">
                                  {d.original_name}
                                </p>
                                <p className="text-[10px] text-ultrion-text-muted font-medium uppercase tracking-wider">
                                  {d.file_type.toUpperCase()} ·{' '}
                                  {d.uploaded_at
                                    ? format(new Date(d.uploaded_at), 'MMM d, yyyy')
                                    : '—'}
                                </p>
                              </div>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                className="p-1.5 text-ultrion-text-muted hover:text-ultrion-accent rounded-md"
                                onClick={() => documentService.download(d.id, d.original_name)}
                                title="Download"
                              >
                                <Download size={14} />
                              </button>
                              <button
                                type="button"
                                className="p-1.5 text-ultrion-text-muted hover:text-red-500 rounded-md disabled:opacity-30"
                                disabled={deleteMutation.isPending}
                                onClick={() => {
                                  if (confirm(`Delete ${d.original_name}?`)) deleteMutation.mutate(d.id);
                                }}
                                title="Delete"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                        {filteredDocs.length === 0 && (
                          <p className="text-xs text-ultrion-text-muted">No files match this filter.</p>
                        )}
                      </div>
                    </section>
                  </div>
                )}
              </div>

              <div className="p-6 border-t border-ultrion-border bg-ultrion-bg/50">
                <button
                  type="button"
                  onClick={() => onUploadRequest?.()}
                  className="w-full py-4 bg-ultrion-navy text-white rounded-2xl flex items-center justify-center gap-3 text-sm font-bold shadow-sm hover:bg-ultrion-accent transition-all group active:scale-[0.98]"
                >
                  <Plus size={20} />
                  <span>Add attachment</span>
                </button>
              </div>
            </div>
          </main>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
