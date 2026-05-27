import React from 'react';
import { format } from 'date-fns';
import { Download, Eye, RotateCcw } from 'lucide-react';
import type { DocumentVersionRow } from '../../services/documentVersionService';
import { cn } from '../../lib/utils';

interface VersionCardProps {
  version: DocumentVersionRow;
  canRestore: boolean;
  isActivePreview?: boolean;
  onPreview: () => void;
  onDownload: () => void;
  onRestore: () => void;
}

function workflowClass(status?: string) {
  const s = (status || 'none').toLowerCase();
  if (s === 'approved') return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  if (s === 'rejected') return 'border-red-200 bg-red-50 text-red-800';
  if (s === 'pending_approval' || s === 'under_review') return 'border-amber-200 bg-amber-50 text-amber-900';
  return 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted';
}

export default function VersionCard({
  version,
  canRestore,
  isActivePreview = false,
  onPreview,
  onDownload,
  onRestore,
}: VersionCardProps) {
  const who = version.uploaded_by?.name || 'Unknown';
  const when = version.created_at ? format(new Date(version.created_at), 'MMM d, yyyy — h:mm a') : '—';

  return (
    <div
      className={cn(
        'rounded-xl border p-4',
        version.is_current || isActivePreview
          ? 'border-ultrion-accent/40 bg-ultrion-accent/5'
          : 'border-ultrion-border bg-white',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ultrion-text-primary">
            Version {version.version_number}
            {version.is_current ? (
              <span className="ml-2 text-[10px] font-bold uppercase tracking-widest text-ultrion-accent">Current</span>
            ) : null}
          </p>
          {version.is_restored_version && version.restored_from_version ? (
            <p className="text-xs text-ultrion-text-muted mt-1">
              Restored from v{version.restored_from_version}
            </p>
          ) : null}
        </div>
        <span
          className={cn(
            'text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border tracking-wider shrink-0',
            workflowClass(version.workflow_status),
          )}
        >
          {(version.workflow_status || 'none').replace(/_/g, ' ')}
        </span>
      </div>

      <dl className="mt-3 space-y-1.5 text-xs text-ultrion-text-secondary">
        <div className="flex justify-between gap-4">
          <dt className="text-ultrion-text-muted">Uploaded by</dt>
          <dd className="font-medium text-ultrion-text-primary text-right">{who}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ultrion-text-muted">Date</dt>
          <dd className="tabular-nums text-right">{when}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ultrion-text-muted">File</dt>
          <dd className="font-medium text-ultrion-text-primary text-right truncate max-w-[180px]">
            {version.original_file_name}
          </dd>
        </div>
      </dl>

      {version.change_summary ? (
        <p className="mt-3 text-xs text-ultrion-text-secondary border-t border-ultrion-border/60 pt-3">
          <span className="font-bold text-ultrion-text-muted uppercase tracking-wider text-[10px]">Summary · </span>
          {version.change_summary}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onPreview}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest',
            isActivePreview
              ? 'border-ultrion-accent bg-ultrion-accent/10 text-ultrion-accent'
              : 'border-ultrion-border text-ultrion-navy hover:bg-ultrion-bg',
          )}
        >
          <Eye size={14} />
          {isActivePreview ? 'Showing' : 'Preview'}
        </button>
        <button
          type="button"
          onClick={onDownload}
          className="inline-flex items-center gap-1.5 rounded-lg border border-ultrion-border px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-ultrion-navy hover:bg-ultrion-bg"
        >
          <Download size={14} />
          Download
        </button>
        {canRestore && !version.is_current ? (
          <button
            type="button"
            onClick={onRestore}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ultrion-border px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-ultrion-navy hover:bg-ultrion-bg"
          >
            <RotateCcw size={14} />
            Restore
          </button>
        ) : null}
      </div>
    </div>
  );
}
