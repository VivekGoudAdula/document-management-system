import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Download, Loader2, FileText, GitBranch } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { pdfjs, Document, Page } from 'react-pdf';
import { dmsDocumentService } from '../../services/dmsDocumentService';
import type { WorkflowHistoryResponse } from '../../services/workflowService';
import { extractApiError } from '../../lib/axios';

import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';

// Vite: `new URL('pdfjs-dist/...', import.meta.url)` resolves to a wrong path (404).
// Load worker from npm at the same version as react-pdf's pdfjs API (fixes version mismatch).
pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface DocumentWorkspaceModalProps {
  isOpen: boolean;
  documentId: string | null;
  onClose: () => void;
}

export default function DocumentWorkspaceModal({ isOpen, documentId, onClose }: DocumentWorkspaceModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const blobRef = useRef<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);

  const detailQ = useQuery({
    queryKey: ['dms', 'document', documentId],
    queryFn: () => dmsDocumentService.get(documentId as string),
    enabled: isOpen && Boolean(documentId),
  });

  const wfQ = useQuery({
    queryKey: ['dms', 'document', documentId, 'workflow'],
    queryFn: () => dmsDocumentService.getWorkflow(documentId as string),
    enabled: isOpen && Boolean(documentId),
  });

  const doc = detailQ.data;
  const wf = wfQ.data as WorkflowHistoryResponse | undefined;

  useEffect(() => {
    if (blobRef.current) {
      URL.revokeObjectURL(blobRef.current);
      blobRef.current = null;
    }
    setBlobUrl(null);
    setPreviewError(null);
    if (!isOpen || !documentId || !doc) return undefined;
    const mime = doc.mime_type || '';
    const isPdf = mime.includes('pdf') || doc.original_name?.toLowerCase().endsWith('.pdf');
    const isImg = mime.startsWith('image/') || /\.(png|jpe?g)$/i.test(doc.original_name ?? '');
    if (!isPdf && !isImg) return undefined;
    let cancelled = false;
    dmsDocumentService
      .fetchPreviewBlob(documentId)
      .then((blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        blobRef.current = url;
        setBlobUrl(url);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPreviewError(extractApiError(err, 'Could not load preview.'));
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, documentId, doc?.id]);

  useEffect(() => {
    return () => {
      if (blobRef.current) {
        URL.revokeObjectURL(blobRef.current);
        blobRef.current = null;
      }
    };
  }, []);

  const canPdf = doc?.mime_type?.includes('pdf') || doc?.original_name?.toLowerCase().endsWith('.pdf');
  const canImage = doc?.mime_type?.startsWith('image/') || /\.(png|jpe?g)$/i.test(doc?.original_name ?? '');

  const metaEntries = useMemo(() => Object.entries(doc?.metadata_values || {}), [doc?.metadata_values]);

  if (!isOpen || !documentId) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-ultrion-navy/85 backdrop-blur-sm flex items-stretch justify-center p-0 md:p-4"
      >
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className="bg-white w-full max-w-6xl max-h-[95vh] md:rounded-2xl border border-ultrion-border shadow-2xl flex flex-col overflow-hidden"
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-ultrion-border bg-ultrion-bg/40">
            <div className="flex items-center gap-3 min-w-0">
              <FileText className="text-ultrion-accent shrink-0" size={22} />
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-ultrion-text-primary truncate">{doc?.title || 'Document'}</h2>
                <p className="text-xs text-ultrion-text-muted truncate">{doc?.original_name}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {doc ? (
                <button
                  type="button"
                  className="rounded-xl border border-ultrion-border px-3 py-2 text-xs font-bold uppercase tracking-widest text-ultrion-text-primary hover:bg-ultrion-bg flex items-center gap-2"
                  onClick={() => dmsDocumentService.download(doc.id, doc.original_name)}
                >
                  <Download size={16} />
                  Download
                </button>
              ) : null}
              <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-ultrion-bg text-ultrion-text-muted">
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto grid md:grid-cols-5 gap-0">
            <div className="md:col-span-3 border-b md:border-b-0 md:border-r border-ultrion-border bg-ultrion-bg/30 p-4 min-h-[320px] flex items-center justify-center">
              {detailQ.isLoading ? (
                <Loader2 className="animate-spin text-ultrion-text-muted" size={28} />
              ) : previewError ? (
                <p className="max-w-md px-4 text-center text-sm text-red-600">{previewError}</p>
              ) : canPdf && blobUrl ? (
                <Document file={blobUrl} onLoadSuccess={({ numPages: n }) => setNumPages(n)} loading={<Loader2 className="animate-spin" />}>
                  <Page pageNumber={page} width={560} renderTextLayer renderAnnotationLayer />
                </Document>
              ) : canImage && blobUrl ? (
                <img src={blobUrl} alt="" className="max-h-[480px] object-contain" />
              ) : (
                <p className="text-sm text-ultrion-text-muted">Preview not available for this file type.</p>
              )}
            </div>
            <div className="md:col-span-2 p-6 space-y-6">
              <div>
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted mb-2">Metadata</h3>
                <div className="space-y-2">
                  {metaEntries.length === 0 ? (
                    <p className="text-xs text-ultrion-text-muted">No metadata values.</p>
                  ) : (
                    metaEntries.map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-4 text-sm border-b border-ultrion-border/60 pb-2">
                        <span className="text-ultrion-text-muted">{k}</span>
                        <span className="text-ultrion-text-primary font-medium truncate">{String(v)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <div>
                <h3 className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted mb-2 flex items-center gap-2">
                  <GitBranch size={14} />
                  Workflow
                </h3>
                {wfQ.isLoading ? (
                  <Loader2 className="animate-spin text-ultrion-text-muted" size={18} />
                ) : wf?.instance ? (
                  <div className="text-xs space-y-2 text-ultrion-text-secondary">
                    <p>
                      Status: <span className="font-semibold text-ultrion-text-primary">{wf.instance.status}</span>
                    </p>
                    <ul className="space-y-1 max-h-40 overflow-y-auto">
                      {(wf.events || []).slice(-12).map((e: { at?: string; action?: string }, i: number) => (
                        <li key={i} className="border-l-2 border-ultrion-border pl-2">
                          {e.action} {e.at ? `· ${new Date(e.at).toLocaleString()}` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-xs text-ultrion-text-muted">No active workflow for this document.</p>
                )}
              </div>
            </div>
          </div>
          {canPdf && numPages > 1 ? (
            <div className="px-6 py-3 border-t border-ultrion-border flex justify-center gap-3 text-sm">
              <button type="button" className="font-bold text-ultrion-text-muted" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Prev
              </button>
              <span className="text-ultrion-text-muted">
                {page} / {numPages}
              </span>
              <button
                type="button"
                className="font-bold text-ultrion-text-muted"
                disabled={page >= numPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
