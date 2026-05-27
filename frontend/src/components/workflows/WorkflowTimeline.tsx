import React from 'react';
import { CheckCircle2, Circle, Clock, XCircle } from 'lucide-react';
import type { WorkflowHistoryResponse, WorkflowTask } from '../../services/workflowService';
import { cn } from '../../lib/utils';

function fmt(ts: string | null | undefined) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return '';
  }
}

function taskStatusIcon(status: string) {
  if (status === 'approved') return <CheckCircle2 size={16} className="text-emerald-600" />;
  if (status === 'rejected') return <XCircle size={16} className="text-red-600" />;
  if (status === 'pending') return <Clock size={16} className="text-amber-600" />;
  return <Circle size={16} className="text-ultrion-text-muted" />;
}

type Props = {
  data: WorkflowHistoryResponse | undefined;
  loading?: boolean;
};

export default function WorkflowTimeline({ data, loading }: Props) {
  if (loading) {
    return <p className="text-xs text-ultrion-text-muted">Loading workflow…</p>;
  }
  if (!data?.instance) {
    return <p className="text-xs text-ultrion-text-muted">No active workflow for this document.</p>;
  }

  const stages = data.template?.levels?.length
    ? data.template.levels.map((lv) => ({
        order: lv.level_order,
        name: lv.stage_name,
      }))
    : (data.template?.stages ?? []).map((s) => ({
        order: s.stage_order,
        name: s.stage_name,
      }));

  const tasksByOrder = new Map<number, WorkflowTask>();
  for (const t of data.tasks ?? []) {
    tasksByOrder.set(t.stage_order, t);
  }

  const uploadedEvent = (data.events ?? []).find((e) => e.action === 'workflow_started');

  return (
    <div className="space-y-0">
      <div className="flex gap-3">
        <div className="flex flex-col items-center">
          <CheckCircle2 size={16} className="text-emerald-600" />
          <div className="w-px flex-1 min-h-6 bg-ultrion-border mt-1" />
        </div>
        <div className="pb-4 flex-1">
          <p className="text-xs font-semibold text-ultrion-text-primary">Uploaded</p>
          <p className="text-[10px] text-ultrion-text-muted mt-0.5">
            {uploadedEvent?.at ? fmt(uploadedEvent.at) : fmt(data.instance.started_at)}
          </p>
        </div>
      </div>

      {stages.map((stage, idx) => {
        const task = tasksByOrder.get(stage.order);
        const isLast = idx === stages.length - 1;
        const completed = data.instance?.status === 'completed';
        return (
          <div key={stage.order} className="flex gap-3">
            <div className="flex flex-col items-center">
              {task ? taskStatusIcon(task.status) : <Circle size={16} className="text-ultrion-text-muted" />}
              {!isLast || !completed ? <div className="w-px flex-1 min-h-6 bg-ultrion-border mt-1" /> : null}
            </div>
            <div className={cn('flex-1', !isLast && 'pb-4')}>
              <p className="text-xs font-semibold text-ultrion-text-primary">{stage.name}</p>
              {task ? (
                <>
                  <p className="text-[10px] text-ultrion-text-muted mt-0.5">
                    {task.assignee_name || task.assignee_email || 'Approver'}
                    {task.completed_at ? ` · ${fmt(task.completed_at)}` : task.created_at ? ` · ${fmt(task.created_at)}` : ''}
                  </p>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-ultrion-text-muted mt-1">{task.status}</p>
                  {(task.comments ?? []).length > 0 ? (
                    <ul className="mt-2 space-y-1 text-[10px] text-ultrion-text-secondary">
                      {task.comments.map((c, i) => (
                        <li key={i} className="rounded-md border border-ultrion-border/60 bg-ultrion-bg/50 px-2 py-1">
                          {c.text}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : (
                <p className="text-[10px] text-ultrion-text-muted mt-0.5">Not started</p>
              )}
            </div>
          </div>
        );
      })}

      {data.instance.status === 'completed' ? (
        <div className="flex gap-3">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-emerald-800">Completed</p>
            <p className="text-[10px] text-ultrion-text-muted mt-0.5">{fmt(data.instance.completed_at)}</p>
          </div>
        </div>
      ) : null}
      {data.instance.status === 'rejected' ? (
        <div className="flex gap-3">
          <XCircle size={16} className="text-red-600 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-red-800">Rejected</p>
            <p className="text-[10px] text-ultrion-text-muted mt-0.5">{fmt(data.instance.completed_at)}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

