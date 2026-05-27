import React, { useRef, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { documentVersionService } from '../../services/documentVersionService';
import { extractApiError } from '../../lib/axios';
import { FormRow } from '../forms/AdminFormFields';
import { cn } from '../../lib/utils';

interface UploadVersionModalProps {
  isOpen: boolean;
  documentId: string | null;
  documentTitle?: string;
  onClose: () => void;
}

export default function UploadVersionModal({ isOpen, documentId, documentTitle, onClose }: UploadVersionModalProps) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [changeSummary, setChangeSummary] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadM = useMutation({
    mutationFn: async () => {
      if (!documentId || !file) throw new Error('Select a file');
      return documentVersionService.upload(documentId, file, changeSummary);
    },
    onSuccess: async () => {
      toast.success('New version uploaded');
      setFile(null);
      setChangeSummary('');
      await qc.invalidateQueries({ queryKey: ['dms', 'document', documentId] });
      await qc.invalidateQueries({ queryKey: ['dms', 'documents'] });
      await qc.invalidateQueries({ queryKey: ['dms', 'versions', documentId] });
      onClose();
    },
    onError: (e) => toast.error(extractApiError(e, 'Upload failed')),
  });

  if (!isOpen || !documentId) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
      <div className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-ultrion-border flex justify-between items-center">
          <div>
            <h3 className="text-lg font-semibold text-ultrion-text-primary">Upload new version</h3>
            <p className="text-xs text-ultrion-text-muted truncate">{documentTitle}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-ultrion-bg text-ultrion-text-muted">
            <X size={20} />
          </button>
        </div>
        <div className="p-5 space-y-5">
          <p className="text-xs text-ultrion-text-muted">
            The previous file is preserved in version history. Workflow will restart if required for this document type.
          </p>
          <FormRow id="version-summary" label="Change summary" required>
            <textarea
              id="version-summary"
              className="enterprise-input min-h-[80px] py-3 resize-y"
              placeholder="e.g. Corrected GST amount mismatch"
              value={changeSummary}
              onChange={(e) => setChangeSummary(e.target.value)}
            />
          </FormRow>
          <input
            ref={fileRef}
            type="file"
            className="sr-only"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={cn(
              'flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8',
              file ? 'border-ultrion-accent bg-ultrion-accent/5' : 'border-ultrion-border hover:border-ultrion-accent/40',
            )}
          >
            <Upload size={22} className="text-ultrion-accent" />
            <span className="text-sm font-semibold">{file ? file.name : 'Choose file'}</span>
          </button>
        </div>
        <div className="px-5 py-4 border-t border-ultrion-border flex justify-end gap-3">
          <button type="button" className="rounded-xl border border-ultrion-border px-5 py-2.5 text-sm font-bold" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!file || !changeSummary.trim() || uploadM.isPending}
            className="rounded-xl bg-ultrion-navy text-white px-5 py-2.5 text-sm font-bold disabled:opacity-50"
            onClick={() => uploadM.mutate()}
          >
            {uploadM.isPending ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="animate-spin" size={16} />
                Uploading…
              </span>
            ) : (
              'Upload version'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
