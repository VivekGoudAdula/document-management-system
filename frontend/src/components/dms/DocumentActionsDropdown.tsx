import React, { useEffect, useRef, useState } from 'react';
import { Download, Pencil, Share2, Trash2, ChevronDown } from 'lucide-react';
import type { RepositoryDocumentRow } from '../../services/dmsDocumentService';

interface DocumentActionsDropdownProps {
  document: RepositoryDocumentRow;
  canEdit: boolean;
  canShare: boolean;
  canDelete: boolean;
  onEdit: () => void;
  onShare: () => void;
  onDownload: () => void;
  onDelete: () => void;
}

export default function DocumentActionsDropdown({
  document,
  canEdit,
  canShare,
  canDelete,
  onEdit,
  onShare,
  onDownload,
  onDelete,
}: DocumentActionsDropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current) return;
      if (ref.current.contains(e.target as Node)) return;
      setOpen(false);
    }
    window.addEventListener('mousedown', onDoc);
    return () => window.removeEventListener('mousedown', onDoc);
  }, []);

  const itemClass =
    'w-full flex items-center gap-2 px-3 py-2 text-sm rounded-xl hover:bg-ultrion-bg/60 text-left';

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        className="rounded-xl border border-ultrion-border px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-ultrion-navy hover:bg-ultrion-bg flex items-center gap-2"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        Actions <ChevronDown size={14} />
      </button>

      {open ? (
        <div className="absolute right-0 mt-2 w-48 bg-white border border-ultrion-border rounded-2xl shadow-2xl z-50 p-1">
          {canEdit ? (
            <button type="button" className={itemClass} onClick={() => (setOpen(false), onEdit())}>
              <Pencil size={16} className="text-ultrion-accent" />
              Edit
            </button>
          ) : null}
          {canShare ? (
            <button type="button" className={itemClass} onClick={() => (setOpen(false), onShare())}>
              <Share2 size={16} className="text-ultrion-accent" />
              Share
            </button>
          ) : null}
          <button type="button" className={itemClass} onClick={() => (setOpen(false), onDownload())}>
            <Download size={16} className="text-ultrion-accent" />
            Download
          </button>
          {canDelete ? (
            <button
              type="button"
              className={itemClass + ' text-red-700'}
              onClick={() => (setOpen(false), onDelete())}
            >
              <Trash2 size={16} />
              Delete
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

