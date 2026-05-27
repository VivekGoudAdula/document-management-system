import React from 'react';
import { GripVertical, Trash2 } from 'lucide-react';
import type { WorkflowLevel } from '../../services/workflowService';
import ApproverSelector from './ApproverSelector';
import { dmsAdminControlClass } from '../forms/AdminFormFields';
import { cn } from '../../lib/utils';

type Props = {
  level: WorkflowLevel;
  index: number;
  companyId: string;
  departmentId: string;
  onChange: (patch: Partial<WorkflowLevel>) => void;
  onRemove: () => void;
  canRemove: boolean;
};

export default function WorkflowLevelCard({
  level,
  index,
  companyId,
  departmentId,
  onChange,
  onRemove,
  canRemove,
}: Props) {
  return (
    <div className="rounded-xl border border-ultrion-border bg-ultrion-bg/40 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-ultrion-text-muted">
          <GripVertical size={14} className="opacity-40" />
          Level {index + 1}
        </div>
        {canRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-red-600 hover:text-red-700"
          >
            <Trash2 size={12} />
            Remove
          </button>
        ) : null}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">Stage name</label>
          <input
            className={cn(dmsAdminControlClass, 'mt-1.5')}
            placeholder="e.g. Finance review"
            value={level.stage_name}
            onChange={(e) => onChange({ stage_name: e.target.value })}
          />
        </div>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">Approver</label>
          <ApproverSelector
            id={`approver-${index}`}
            companyId={companyId}
            departmentId={departmentId}
            value={level.approver_user_id}
            onChange={(userId, role) => onChange({ approver_user_id: userId, approver_role: role })}
            className={cn(dmsAdminControlClass, 'mt-1.5')}
          />
        </div>
      </div>
    </div>
  );
}
