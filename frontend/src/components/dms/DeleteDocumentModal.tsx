import React from 'react';
import { Loader2, Trash2, X } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { dmsDocumentService, type RepositoryDocumentRow } from '../../services/dmsDocumentService';
import { extractApiError } from '../../lib/axios';

interface DeleteDocumentModalProps {
  isOpen: boolean;
  document: RepositoryDocumentRow | null;
  onClose: () => void;
  onDeleted?: () => void;
}

export default function DeleteDocumentModal({ isOpen, document, onClose, onDeleted }: DeleteDocumentModalProps) {
  const qc = useQueryClient();
  const docId = document?.id ?? '';

  const delM = useMutation({
    mutationFn: async () => {
      if (!docId) throw new Error('Missing document id');
      await dmsDocumentService.delete(docId);
    },
    onSuccess: async () => {
      toast.success('Document deleted (soft delete)');
      await qc.invalidateQueries({ queryKey: ['dms', 'documents'] });
      await qc.invalidateQueries({ queryKey: ['dms', 'document', docId] });
      onClose();
      onDeleted?.();
    },
    onError: (e) => toast.error(extractApiError(e, 'Delete failed')),
  });

  if (!isOpen || !document) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
      <div className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-ultrion-border flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Trash2 size={20} className="text-red-700" />
            <h3 className="text-lg font-semibold text-ultrion-text-primary">Delete document</h3>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-ultrion-bg text-ultrion-text-muted">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-ultrion-text-secondary">
            Are you sure you want to delete this document? This is a <b>soft delete</b> — the file and audit governance records remain preserved.
          </p>
          <div className="rounded-xl border border-ultrion-border bg-ultrion-bg/40 p-4">
            <p className="text-xs font-bold uppercase tracking-widest text-ultrion-text-muted">Document</p>
            <p className="text-sm font-semibold text-ultrion-text-primary truncate">{document.title || document.original_name}</p>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-ultrion-border flex justify-end gap-3 shrink-0">
          <button
            type="button"
            className="rounded-xl border border-ultrion-border bg-white px-5 py-3 text-sm font-bold text-ultrion-text-primary hover:border-ultrion-accent/30 disabled:opacity-50"
            onClick={onClose}
            disabled={delM.isPending}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-xl border border-red-300 bg-red-50 px-6 py-3 text-sm font-bold text-red-800 hover:bg-red-100 disabled:opacity-50"
            onClick={() => delM.mutate()}
            disabled={!docId || delM.isPending}
          >
            {delM.isPending ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="animate-spin" size={18} />
                Deleting…
              </span>
            ) : (
              'Delete Document'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

