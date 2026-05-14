import React, { useCallback, useMemo, useState } from 'react';
import { X, Upload, FileText, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { transactionService, type TransactionRow } from '../services/transactionService';
import { documentService } from '../services/documentService';
import { extractApiError } from '../lib/axios';
import { cn } from '../lib/utils';

interface DocumentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTransactionId?: string | null;
  /** Rows already loaded on the repository table (any filters); fills the picker until the full list request finishes. */
  pickerFallback?: TransactionRow[];
}

export default function DocumentUploadModal({
  isOpen,
  onClose,
  defaultTransactionId,
  pickerFallback = [],
}: DocumentUploadModalProps) {
  const qc = useQueryClient();
  const [transactionId, setTransactionId] = useState<string>(defaultTransactionId ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Prefetch while this component is mounted (Repository page) so the picker is not empty on first open.
  // Merge with `pickerFallback` so rows visible in the filtered table still appear if this request is slow or errors.
  const uploadPickerQ = useQuery({
    queryKey: ['transactions', 'upload-picker', 1, 100],
    queryFn: () => transactionService.list({ page: 1, page_size: 100 }),
    enabled: true,
    staleTime: 60_000,
    retry: 1,
  });

  const pickerOptions = useMemo(() => {
    const map = new Map<string, TransactionRow>();
    for (const t of uploadPickerQ.data?.items ?? []) map.set(t.id, t);
    for (const t of pickerFallback) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    return [...map.values()];
  }, [uploadPickerQ.data?.items, pickerFallback]);

  React.useEffect(() => {
    if (!isOpen) return;
    setTransactionId(defaultTransactionId ?? '');
    setFile(null);
  }, [isOpen, defaultTransactionId]);

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!transactionId) throw new Error('Select a transaction');
      if (!file) throw new Error('Choose a file');
      return documentService.upload(transactionId, file);
    },
    onSuccess: () => {
      toast.success('Document uploaded');
      qc.invalidateQueries({ queryKey: ['transactions'] });
      qc.invalidateQueries({ queryKey: ['transaction'] });
      qc.invalidateQueries({ queryKey: ['documents'] });
      setFile(null);
      onClose();
    },
    onError: (err) => {
      toast.error(extractApiError(err, 'Upload failed'));
    },
  });

  const progress = useMemo(() => {
    if (uploadMutation.isPending) return 'Uploading…';
    return '';
  }, [uploadMutation.isPending]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  }, []);

  const onFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) setFile(f);
  }, []);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[60] bg-ultrion-navy/60 backdrop-blur-sm flex items-center justify-center p-6"
      >
        <motion.div
          initial={{ scale: 0.97, opacity: 0, y: 12 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.97, opacity: 0, y: 12 }}
          className="bg-white w-full max-w-lg rounded-2xl border border-ultrion-border shadow-xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-ultrion-border">
            <div>
              <h3 className="text-sm font-bold text-ultrion-text-primary">Upload document</h3>
              <p className="text-[11px] text-ultrion-text-muted mt-0.5">
                PDF, DOCX, XLSX, PNG, JPG · max 25MB
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-ultrion-text-muted hover:bg-ultrion-bg"
            >
              <X size={18} />
            </button>
          </div>

          <div className="p-6 space-y-5">
            <div>
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
                Transaction
              </label>
              <div className="relative mt-2">
                <select
                  value={transactionId}
                  onChange={(e) => setTransactionId(e.target.value)}
                  disabled={uploadPickerQ.isLoading && pickerOptions.length === 0}
                  className="w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent disabled:opacity-60"
                >
                  <option value="">
                    {uploadPickerQ.isLoading && pickerOptions.length === 0
                      ? 'Loading transactions…'
                      : 'Select transaction…'}
                  </option>
                  {pickerOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.txn_id} · {t.po_number}
                    </option>
                  ))}
                </select>
                {uploadPickerQ.isFetching && pickerOptions.length > 0 ? (
                  <Loader2
                    className="absolute right-9 top-1/2 -translate-y-1/2 animate-spin text-ultrion-text-muted pointer-events-none"
                    size={16}
                  />
                ) : null}
              </div>
              {uploadPickerQ.isError ? (
                <p className="text-[11px] text-red-600 font-semibold mt-1.5">
                  {extractApiError(uploadPickerQ.error, 'Could not load transactions.')}{' '}
                  <button
                    type="button"
                    className="underline font-bold"
                    onClick={() => uploadPickerQ.refetch()}
                  >
                    Retry
                  </button>
                </p>
              ) : null}
              {!uploadPickerQ.isLoading && !uploadPickerQ.isError && pickerOptions.length === 0 ? (
                <p className="text-[11px] text-ultrion-text-muted mt-1.5">
                  No transactions yet. Use <span className="font-bold">New transaction</span> to create a workspace, then
                  upload files here.
                </p>
              ) : null}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={cn(
                'rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
                dragOver ? 'border-ultrion-accent bg-ultrion-accent/5' : 'border-ultrion-border bg-ultrion-bg/50',
              )}
            >
              <input type="file" className="hidden" id="dms-upload-input" onChange={onFileInput} />
              <label htmlFor="dms-upload-input" className="cursor-pointer flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-white border border-ultrion-border flex items-center justify-center text-ultrion-accent">
                  <Upload size={22} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-ultrion-text-primary">Drag & drop or browse</p>
                  <p className="text-xs text-ultrion-text-muted mt-1">Single file per upload</p>
                </div>
              </label>
            </div>

            {file && (
              <div className="flex items-center gap-3 p-3 rounded-xl border border-ultrion-border bg-white">
                <FileText size={18} className="text-ultrion-text-muted" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold truncate">{file.name}</p>
                  <p className="text-[10px] text-ultrion-text-muted">
                    {(file.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                </div>
                <button
                  type="button"
                  className="text-[11px] font-bold text-ultrion-text-muted hover:text-red-600"
                  onClick={() => setFile(null)}
                >
                  Remove
                </button>
              </div>
            )}

            {progress && (
              <div className="flex items-center gap-2 text-xs text-ultrion-text-muted">
                <Loader2 className="animate-spin" size={16} />
                {progress}
              </div>
            )}
          </div>

          <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-ultrion-text-muted hover:bg-white border border-transparent hover:border-ultrion-border"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={uploadMutation.isPending || !transactionId || !file}
              onClick={() => uploadMutation.mutate()}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-ultrion-navy text-white disabled:opacity-40"
            >
              Upload
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
