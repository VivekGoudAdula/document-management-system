import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { documentVersionService } from '../../services/documentVersionService';
import { extractApiError } from '../../lib/axios';
import { useAuthStore } from '../../store/authStore';
import VersionCard from './VersionCard';
import type { DocumentVersionRow } from '../../services/documentVersionService';
import { motion, AnimatePresence } from 'motion/react';

interface VersionHistoryDrawerProps {
  isOpen: boolean;
  documentId: string | null;
  documentTitle?: string;
  viewingVersionId?: string | null;
  onPreviewVersion: (version: DocumentVersionRow) => void;
  onClose: () => void;
}

export default function VersionHistoryDrawer({
  isOpen,
  documentId,
  documentTitle,
  viewingVersionId,
  onPreviewVersion,
  onClose,
}: VersionHistoryDrawerProps) {
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);

  const canRestore =
    user?.role === 'company_admin' || user?.role === 'department_poc' || user?.role === 'super_admin';

  const versionsQ = useQuery({
    queryKey: ['dms', 'versions', documentId],
    queryFn: () => documentVersionService.list(documentId as string),
    enabled: isOpen && Boolean(documentId),
  });

  const restoreM = useMutation({
    mutationFn: (versionId: string) => documentVersionService.restore(documentId as string, versionId),
    onSuccess: async (newVersion) => {
      toast.success('Version restored as new current version');
      setConfirmRestoreId(null);
      await qc.invalidateQueries({ queryKey: ['dms', 'versions', documentId] });
      await qc.invalidateQueries({ queryKey: ['dms', 'document', documentId] });
      await qc.invalidateQueries({ queryKey: ['dms', 'documents'] });
      onPreviewVersion({ ...newVersion, is_current: true });
    },
    onError: (e) => toast.error(extractApiError(e, 'Restore failed')),
  });

  if (!isOpen || !documentId) return null;

  const items = versionsQ.data ?? [];
  const currentVersion = items.find((v) => v.is_current) ?? items[0];
  const olderVersions = items.filter((v) => !v.is_current);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[55] bg-ultrion-navy/50 backdrop-blur-sm"
        onClick={onClose}
      />
      <motion.aside
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.22 }}
        className="fixed top-0 right-0 z-[56] h-full w-full max-w-md bg-white border-l border-ultrion-border shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-ultrion-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <History size={20} className="text-ultrion-accent" />
            <div>
              <h3 className="text-lg font-semibold text-ultrion-text-primary">Version history</h3>
              <p className="text-xs text-ultrion-text-muted truncate">{documentTitle}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-ultrion-bg text-ultrion-text-muted">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {versionsQ.isLoading ? (
            <p className="text-sm text-ultrion-text-muted flex items-center gap-2">
              <Loader2 className="animate-spin" size={18} />
              Loading versions…
            </p>
          ) : items.length === 0 ? (
            <p className="text-sm text-ultrion-text-muted">No versions recorded yet.</p>
          ) : (
            <>
              {currentVersion ? (
                <div className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-accent">
                    Latest version · always in preview
                  </p>
                  <VersionCard
                    version={currentVersion}
                    canRestore={canRestore}
                    isActivePreview={!viewingVersionId || viewingVersionId === currentVersion.id}
                    onPreview={() => onPreviewVersion(currentVersion)}
                    onDownload={() =>
                      documentVersionService.download(documentId, currentVersion.id, currentVersion.original_file_name)
                    }
                    onRestore={() => setConfirmRestoreId(currentVersion.id)}
                  />
                </div>
              ) : null}
              {olderVersions.length > 0 ? (
                <div className="space-y-3 pt-2 border-t border-ultrion-border">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">
                    Previous versions
                  </p>
                  {olderVersions.map((v) => (
                    <VersionCard
                      key={v.id}
                      version={v}
                      canRestore={canRestore}
                      isActivePreview={viewingVersionId === v.id}
                      onPreview={() => onPreviewVersion(v)}
                      onDownload={() => documentVersionService.download(documentId, v.id, v.original_file_name)}
                      onRestore={() => setConfirmRestoreId(v.id)}
                    />
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>

        {confirmRestoreId ? (
          <div className="shrink-0 border-t border-ultrion-border p-5 bg-ultrion-bg/40">
            <p className="text-sm text-ultrion-text-secondary mb-3">
              Restore this version? A new version will be created from the selected file. Newer versions are not deleted.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                className="rounded-xl border border-ultrion-border px-4 py-2 text-sm font-bold"
                onClick={() => setConfirmRestoreId(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoreM.isPending}
                className="rounded-xl bg-ultrion-navy text-white px-4 py-2 text-sm font-bold disabled:opacity-50"
                onClick={() => restoreM.mutate(confirmRestoreId)}
              >
                {restoreM.isPending ? 'Restoring…' : 'Confirm restore'}
              </button>
            </div>
          </div>
        ) : null}
      </motion.aside>
    </AnimatePresence>
  );
}
