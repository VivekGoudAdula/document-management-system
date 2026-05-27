import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Download, Loader2, FileText, GitBranch, Shield, Eye, Share2, Pencil, History, Upload } from 'lucide-react';
import DocumentActivityDrawer from '../audit/DocumentActivityDrawer';
import { motion, AnimatePresence } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { pdfjs, Document, Page } from 'react-pdf';
import { dmsDocumentService } from '../../services/dmsDocumentService';
import { documentVersionService, type DocumentVersionRow } from '../../services/documentVersionService';
import type { WorkflowHistoryResponse } from '../../services/workflowService';
import WorkflowTimeline from '../workflows/WorkflowTimeline';
import { extractApiError } from '../../lib/axios';
import EditDocumentModal from './EditDocumentModal';
import ShareDocumentModal from './ShareDocumentModal';
import VersionHistoryDrawer from './VersionHistoryDrawer';
import UploadVersionModal from './UploadVersionModal';
import { useAuthStore } from '../../store/authStore';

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
  const [activityOpen, setActivityOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);
  const [uploadVersionOpen, setUploadVersionOpen] = useState(false);
  /** null = always show latest / current version in the main preview pane */
  const [viewingVersion, setViewingVersion] = useState<DocumentVersionRow | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const prevCurrentVersionRef = useRef<number | undefined>(undefined);
  const user = useAuthStore((s) => s.user);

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
    if (!isOpen) {
      setViewingVersion(null);
      prevCurrentVersionRef.current = undefined;
    }
  }, [isOpen]);

  useEffect(() => {
    const cur = doc?.current_version ?? doc?.version ?? 1;
    if (prevCurrentVersionRef.current !== undefined && cur > prevCurrentVersionRef.current) {
      setViewingVersion(null);
    }
    prevCurrentVersionRef.current = cur;
  }, [doc?.current_version, doc?.version, doc?.id]);

  const previewMime = viewingVersion?.mime_type || doc?.mime_type || '';
  const previewName = viewingVersion?.original_file_name || doc?.original_name || '';

  useEffect(() => {
    if (blobRef.current) {
      URL.revokeObjectURL(blobRef.current);
      blobRef.current = null;
    }
    setBlobUrl(null);
    setPreviewError(null);
    if (!isOpen || !documentId || !doc) return undefined;

    const isPdf = previewMime.includes('pdf') || previewName.toLowerCase().endsWith('.pdf');
    const isImg = previewMime.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(previewName);
    if (!isPdf && !isImg) return undefined;

    let cancelled = false;
    setPreviewLoading(true);

    const loadBlob = viewingVersion
      ? documentVersionService.fetchPreviewBlob(documentId, viewingVersion.id)
      : dmsDocumentService.fetchPreviewBlob(documentId);

    loadBlob
      .then((blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        blobRef.current = url;
        setBlobUrl(url);
        setPage(1);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPreviewError(extractApiError(err, 'Could not load preview.'));
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, documentId, doc?.id, doc?.current_version, doc?.latest_version_id, viewingVersion?.id, previewMime, previewName]);

  const handlePreviewVersion = (version: DocumentVersionRow) => {
    if (version.is_current) {
      setViewingVersion(null);
    } else {
      setViewingVersion(version);
    }
    setVersionHistoryOpen(false);
    requestAnimationFrame(() => {
      previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  useEffect(() => {
    return () => {
      if (blobRef.current) {
        URL.revokeObjectURL(blobRef.current);
        blobRef.current = null;
      }
    };
  }, []);

  const versionLabel = doc?.current_version ?? doc?.version;
  const canPdf = previewMime.includes('pdf') || previewName.toLowerCase().endsWith('.pdf');
  const canImage = previewMime.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(previewName);
  const displayVersionNumber = viewingVersion?.version_number ?? versionLabel;
  const isViewingHistorical = Boolean(viewingVersion && !viewingVersion.is_current);

  const metaEntries = useMemo(() => Object.entries(doc?.metadata_values || {}), [doc?.metadata_values]);

  const canUploadVersion =
    user?.role === 'company_admin' ||
    user?.role === 'department_poc' ||
    user?.role === 'super_admin' ||
    (doc?.uploaded_by ? doc.uploaded_by === user?.id : false);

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
                <p className="text-xs text-ultrion-text-muted truncate">
                  {doc?.original_name}
                  {versionLabel ? ` · v${versionLabel}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {doc ? (
                <>
                  <button
                    type="button"
                    className="rounded-xl border border-ultrion-border px-3 py-2 text-xs font-bold uppercase tracking-widest text-ultrion-navy hover:bg-ultrion-bg flex items-center gap-2"
                    onClick={() => {
                      setViewingVersion(null);
                      previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    <Eye size={16} />
                    Preview
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-ultrion-border px-3 py-2 text-xs font-bold uppercase tracking-widest text-ultrion-navy hover:bg-ultrion-bg flex items-center gap-2"
                    onClick={() => setActivityOpen(true)}
                  >
                    <Shield size={16} />
                    Activity
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-ultrion-border px-3 py-2 text-xs font-bold uppercase tracking-widest text-ultrion-text-primary hover:bg-ultrion-bg flex items-center gap-2"
                    onClick={() => setShareOpen(true)}
                  >
                    <Share2 size={16} />
                    Share
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-ultrion-border px-3 py-2 text-xs font-bold uppercase tracking-widest text-ultrion-text-primary hover:bg-ultrion-bg flex items-center gap-2"
                    onClick={() => setEditOpen(true)}
                  >
                    <Pencil size={16} />
                    Edit
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-ultrion-border px-3 py-2 text-xs font-bold uppercase tracking-widest text-ultrion-navy hover:bg-ultrion-bg flex items-center gap-2"
                    onClick={() => setVersionHistoryOpen(true)}
                  >
                    <History size={16} />
                    Version history
                  </button>
                  <button
                    type="button"
                    disabled={!canUploadVersion}
                    className="rounded-xl border border-ultrion-border px-3 py-2 text-xs font-bold uppercase tracking-widest text-ultrion-navy hover:bg-ultrion-bg flex items-center gap-2 disabled:opacity-40"
                    onClick={() => setUploadVersionOpen(true)}
                  >
                    <Upload size={16} />
                    Upload new version
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-ultrion-border px-3 py-2 text-xs font-bold uppercase tracking-widest text-ultrion-text-primary hover:bg-ultrion-bg flex items-center gap-2"
                    onClick={() => dmsDocumentService.download(doc.id, doc.original_name)}
                  >
                    <Download size={16} />
                    Download
                  </button>
                </>
              ) : null}
              <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-ultrion-bg text-ultrion-text-muted">
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto grid md:grid-cols-5 gap-0">
            <div
              ref={previewRef}
              className="md:col-span-3 border-b md:border-b-0 md:border-r border-ultrion-border bg-ultrion-bg/30 p-4 min-h-[320px] flex flex-col"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md border ${
                      isViewingHistorical
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-ultrion-accent/30 bg-ultrion-accent/10 text-ultrion-accent'
                    }`}
                  >
                    {isViewingHistorical ? `Viewing v${displayVersionNumber}` : `Current · v${displayVersionNumber ?? 1}`}
                  </span>
                  {!isViewingHistorical ? (
                    <span className="text-xs text-ultrion-text-muted">Latest version</span>
                  ) : null}
                </div>
                {isViewingHistorical ? (
                  <button
                    type="button"
                    className="text-[10px] font-bold uppercase tracking-widest text-ultrion-navy hover:underline"
                    onClick={() => setViewingVersion(null)}
                  >
                    Back to current (v{versionLabel ?? 1})
                  </button>
                ) : null}
              </div>
              <div className="flex-1 flex items-center justify-center min-h-[280px]">
                {detailQ.isLoading || previewLoading ? (
                  <Loader2 className="animate-spin text-ultrion-text-muted" size={28} />
                ) : previewError ? (
                  <p className="max-w-md px-4 text-center text-sm text-red-600">{previewError}</p>
                ) : canPdf && blobUrl ? (
                  <Document file={blobUrl} onLoadSuccess={({ numPages: n }) => setNumPages(n)} loading={<Loader2 className="animate-spin" />}>
                    <Page pageNumber={page} width={560} renderTextLayer renderAnnotationLayer />
                  </Document>
                ) : canImage && blobUrl ? (
                  <img src={blobUrl} alt="" className="max-h-[480px] max-w-full object-contain" />
                ) : (
                  <p className="text-sm text-ultrion-text-muted">Preview not available for this file type.</p>
                )}
              </div>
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
                <WorkflowTimeline data={wf} loading={wfQ.isLoading} />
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
      <DocumentActivityDrawer
        isOpen={activityOpen}
        documentId={documentId}
        documentTitle={doc?.title || doc?.original_name}
        onClose={() => setActivityOpen(false)}
      />
      <EditDocumentModal
        isOpen={editOpen}
        document={doc ?? null}
        onClose={() => setEditOpen(false)}
      />
      <ShareDocumentModal
        isOpen={shareOpen}
        document={doc ?? null}
        onClose={() => setShareOpen(false)}
      />
      <VersionHistoryDrawer
        isOpen={versionHistoryOpen}
        documentId={documentId}
        documentTitle={doc?.title || doc?.original_name}
        viewingVersionId={viewingVersion?.id ?? null}
        onPreviewVersion={handlePreviewVersion}
        onClose={() => setVersionHistoryOpen(false)}
      />
      <UploadVersionModal
        isOpen={uploadVersionOpen}
        documentId={documentId}
        documentTitle={doc?.title || doc?.original_name}
        onClose={() => setUploadVersionOpen(false)}
      />
    </AnimatePresence>
  );
}
