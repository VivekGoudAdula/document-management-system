import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { cn } from '../../lib/utils';

type TableRowActionsProps = {
  onEdit: () => void;
  onDelete: () => void;
  editLabel?: string;
  deleteLabel?: string;
  disableEdit?: boolean;
  disableDelete?: boolean;
  hideDelete?: boolean;
  className?: string;
};

export default function TableRowActions({
  onEdit,
  onDelete,
  editLabel = 'Edit',
  deleteLabel = 'Delete',
  disableEdit,
  disableDelete,
  hideDelete,
  className,
}: TableRowActionsProps) {
  const btn =
    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div className={cn('flex flex-wrap justify-end gap-1.5', className)}>
      <button
        type="button"
        title={editLabel}
        disabled={disableEdit}
        onClick={(e) => {
          e.stopPropagation();
          onEdit();
        }}
        className={cn(btn, 'border-ultrion-border bg-white text-ultrion-text-primary hover:border-ultrion-accent hover:text-ultrion-accent')}
      >
        <Pencil size={14} aria-hidden />
        {editLabel}
      </button>
      {!hideDelete && (
        <button
          type="button"
          title={deleteLabel}
          disabled={disableDelete}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className={cn(btn, 'border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100')}
        >
          <Trash2 size={14} aria-hidden />
          {deleteLabel}
        </button>
      )}
    </div>
  );
}
