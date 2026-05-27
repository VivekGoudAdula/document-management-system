import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { WorkflowLevel } from '../../services/workflowService';
import WorkflowLevelCard from './WorkflowLevelCard';
import { dmsAdminControlClass } from '../forms/AdminFormFields';
import { cn } from '../../lib/utils';

export type WorkflowBuilderValue = {
  workflow_name: string;
  description: string;
  levels: WorkflowLevel[];
};

type Props = {
  open: boolean;
  onClose: () => void;
  companyId: string;
  departmentId: string;
  documentTypeName: string;
  initial?: Partial<WorkflowBuilderValue>;
  onConfirm: (value: WorkflowBuilderValue) => void;
};

function emptyLevel(order: number): WorkflowLevel {
  return {
    level_order: order,
    stage_name: '',
    approver_user_id: '',
    approver_role: 'employee',
  };
}

export default function WorkflowBuilderModal({
  open,
  onClose,
  companyId,
  departmentId,
  documentTypeName,
  initial,
  onConfirm,
}: Props) {
  const [workflowName, setWorkflowName] = useState(initial?.workflow_name ?? `${documentTypeName} Approval`);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [levels, setLevels] = useState<WorkflowLevel[]>(
    initial?.levels?.length ? initial.levels : [emptyLevel(1)],
  );

  if (!open) return null;

  const updateLevel = (idx: number, patch: Partial<WorkflowLevel>) => {
    setLevels((prev) => prev.map((lv, i) => (i === idx ? { ...lv, ...patch, level_order: i + 1 } : { ...lv, level_order: i + 1 })));
  };

  const addLevel = () => setLevels((prev) => [...prev, emptyLevel(prev.length + 1)]);

  const removeLevel = (idx: number) =>
    setLevels((prev) => prev.filter((_, i) => i !== idx).map((lv, i) => ({ ...lv, level_order: i + 1 })));

  const valid =
    workflowName.trim() &&
    levels.length > 0 &&
    levels.every((lv) => lv.stage_name.trim() && lv.approver_user_id.trim());

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-ultrion-navy/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-ultrion-border bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-ultrion-border px-6 py-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ultrion-text-muted">Workflow configuration</p>
            <h3 className="mt-1 text-lg font-semibold text-ultrion-text-primary">Approval pipeline</h3>
            <p className="mt-1 text-xs text-ultrion-text-muted">Define stages and approvers for this document type.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-ultrion-text-muted hover:bg-ultrion-bg">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-5 px-6 py-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">Workflow name</label>
              <input
                className={cn(dmsAdminControlClass, 'mt-1.5')}
                value={workflowName}
                onChange={(e) => setWorkflowName(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">Description</label>
              <input
                className={cn(dmsAdminControlClass, 'mt-1.5')}
                placeholder="Optional"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-ultrion-text-primary">Approval levels</p>
              <button
                type="button"
                onClick={addLevel}
                className="inline-flex items-center gap-1 rounded-lg border border-ultrion-border px-3 py-1.5 text-xs font-bold text-ultrion-navy hover:bg-ultrion-bg"
              >
                <Plus size={14} />
                Add level
              </button>
            </div>
            {levels.map((lv, idx) => (
              <WorkflowLevelCard
                key={idx}
                level={lv}
                index={idx}
                companyId={companyId}
                departmentId={departmentId}
                onChange={(patch) => updateLevel(idx, patch)}
                onRemove={() => removeLevel(idx)}
                canRemove={levels.length > 1}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-ultrion-border bg-ultrion-bg/30 px-6 py-4">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-bold text-ultrion-text-muted">
            Cancel
          </button>
          <button
            type="button"
            disabled={!valid}
            onClick={() =>
              onConfirm({
                workflow_name: workflowName.trim(),
                description: description.trim(),
                levels: levels.map((lv, i) => ({ ...lv, level_order: i + 1 })),
              })
            }
            className="rounded-xl bg-ultrion-navy px-5 py-2 text-xs font-bold text-white disabled:opacity-40"
          >
            Save workflow
          </button>
        </div>
      </div>
    </div>
  );
}
