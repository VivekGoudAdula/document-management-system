import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isToday } from 'date-fns';
import {
  CheckCircle2,
  ClipboardList,
  Loader2,
  MessageSquare,
  Search,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { workflowService, type WorkflowTask } from '../../services/workflowService';
import { procurementService } from '../../services/procurementService';
import { extractApiError } from '../../lib/axios';

function fmt(ts: string | null | undefined) {
  if (!ts) return '—';
  try {
    return format(new Date(ts), 'MMM d, yyyy HH:mm');
  } catch {
    return '—';
  }
}

export default function EmployeeTasksPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = React.useState('');

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const tasksQ = useQuery({
    queryKey: ['workflows', 'my-tasks', status, debounced],
    queryFn: () =>
      workflowService.getMyTasks({
        status: status || undefined,
        search: debounced || undefined,
      }),
  });

  const allSummaryQ = useQuery({
    queryKey: ['workflows', 'my-tasks', 'summary-pending'],
    queryFn: () => workflowService.getMyTasks({ status: 'pending' }),
    staleTime: 30_000,
  });

  const items = tasksQ.data?.items ?? [];

  const summary = useMemo(() => {
    const pending = allSummaryQ.data?.items?.length ?? 0;
    return { pending };
  }, [allSummaryQ.data]);

  const [modalTask, setModalTask] = useState<WorkflowTask | null>(null);

  return (
    <div className="p-8 space-y-8">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">My tasks</h2>
        <p className="text-sm text-ultrion-text-secondary mt-1">
          Only your current-stage approvals appear here. The next level is notified after you approve.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
        {[
          { label: 'Awaiting your action', value: summary.pending, icon: ClipboardList },
        ].map((c) => (
          <div key={c.label} className="enterprise-card p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">{c.label}</p>
                <p className="text-3xl font-semibold text-ultrion-text-primary mt-2 tabular-nums">{c.value}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent">
                <c.icon size={20} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="enterprise-card p-5 flex flex-col md:flex-row gap-4 md:items-end">
        <div className="flex-1 min-w-[200px] max-w-md">
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Search</label>
          <div className="relative mt-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Transaction id…"
              className="w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg pl-10 pr-3 text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
        </div>
        <div className="w-full md:w-44">
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
          >
            <option value="">All</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[960px]">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header">Transaction</th>
                <th className="table-header">Stage</th>
                <th className="table-header">Assigned</th>
                <th className="table-header">Status</th>
                <th className="table-header">Priority</th>
                <th className="table-header text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tasksQ.isLoading && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-ultrion-text-muted">
                    <Loader2 className="inline animate-spin mr-2" size={16} />
                    Loading tasks…
                  </td>
                </tr>
              )}
              {!tasksQ.isLoading &&
                items.map((row) => (
                  <tr key={row.id} className="border-b border-ultrion-border hover:bg-ultrion-accent/[0.02]">
                    <td className="table-cell">
                      <div className="font-mono text-xs text-ultrion-accent font-medium">{row.transaction_label || row.transaction_id}</div>
                      <div className="text-xs text-ultrion-text-muted">{row.vendor_name}</div>
                    </td>
                    <td className="table-cell text-sm font-semibold">{row.stage_name}</td>
                    <td className="table-cell text-xs text-ultrion-text-secondary">{fmt(row.created_at)}</td>
                    <td className="table-cell">
                      <span className="text-[10px] font-bold uppercase px-2 py-1 rounded-md border border-ultrion-border bg-ultrion-bg">
                        {row.status}
                      </span>
                    </td>
                    <td className="table-cell text-xs capitalize">{row.priority ?? 'normal'}</td>
                    <td className="table-cell text-right">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const tid = String(row.transaction_id || '');
                            if (tid.startsWith('dms:')) {
                              navigate(`/employee/documents/${tid.slice(4)}`);
                            } else {
                              navigate(`/employee/procurement/${tid}`);
                            }
                          }}
                          className="px-2 py-1.5 text-[10px] font-bold rounded-lg border border-ultrion-border bg-white text-ultrion-text-muted hover:text-ultrion-accent"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => setModalTask(row)}
                          className="px-2 py-1.5 text-[10px] font-bold rounded-lg bg-ultrion-navy text-white"
                        >
                          Open
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!tasksQ.isLoading && items.length === 0 && (
          <div className="px-6 py-16 text-center text-sm text-ultrion-text-muted">No tasks match your filters.</div>
        )}
      </div>

      {modalTask && (
        <TaskActionModal
          task={modalTask}
          onClose={() => setModalTask(null)}
          onInvalidate={() => {
            qc.invalidateQueries({ queryKey: ['workflows'] });
            qc.invalidateQueries({ queryKey: ['procurement'] });
            qc.invalidateQueries({ queryKey: ['employee'] });
          }}
        />
      )}
    </div>
  );
}

function TaskActionModal({
  task,
  onClose,
  onInvalidate,
}: {
  task: WorkflowTask;
  onClose: () => void;
  onInvalidate: () => void;
}) {
  const [comment, setComment] = useState('');
  const isDms = String(task.transaction_id || '').startsWith('dms:');
  const detailQ = useQuery({
    queryKey: ['procurement', task.transaction_id, 'task-modal'],
    queryFn: () => procurementService.getById(task.transaction_id),
    enabled: !isDms,
  });
  const histQ = useQuery({
    queryKey: ['workflows', 'history', task.transaction_id, 'task-modal'],
    queryFn: () => workflowService.getWorkflowHistory(task.transaction_id),
  });

  const approveM = useMutation({
    mutationFn: () => workflowService.approveTask(task.id, comment),
    onSuccess: async (res) => {
      const msg = res.workflow_completed
        ? 'Workflow completed — document approved'
        : 'Approved — sent to next approver';
      toast.success(msg);
      onInvalidate();
      onClose();
    },
    onError: (e) => toast.error(extractApiError(e, 'Approve failed')),
  });

  const rejectM = useMutation({
    mutationFn: () => workflowService.rejectTask(task.id, comment.trim()),
    onSuccess: async (res) => {
      const msg =
        res.workflow_status === 'returned'
          ? 'Returned to previous approver for review'
          : 'Document rejected — uploader notified';
      toast.success(msg);
      onInvalidate();
      onClose();
    },
    onError: (e) => toast.error(extractApiError(e, 'Reject failed')),
  });

  const commentM = useMutation({
    mutationFn: () => workflowService.addTaskComment(task.id, comment.trim()),
    onSuccess: async () => {
      toast.success('Comment added');
      setComment('');
      await histQ.refetch();
      onInvalidate();
    },
    onError: (e) => toast.error(extractApiError(e, 'Comment failed')),
  });

  const txn = detailQ.data?.transaction;
  const docs = detailQ.data?.documents ?? [];

  return (
    <div className="fixed inset-0 z-[90] bg-ultrion-navy/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-2xl max-h-[92vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-ultrion-border flex justify-between items-center shrink-0">
          <div>
            <h3 className="text-sm font-bold">Task · {task.stage_name}</h3>
            <p className="text-xs text-ultrion-text-muted mt-0.5">{txn?.transaction_id ?? task.transaction_id}</p>
          </div>
          <button type="button" className="text-xs font-bold text-ultrion-text-muted" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {!isDms ? (
            <>
              <section className="rounded-xl border border-ultrion-border p-4 bg-ultrion-bg/30">
                <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-2">Transaction</h4>
                {detailQ.isLoading ? (
                  <Loader2 className="animate-spin text-ultrion-text-muted" size={18} />
                ) : txn ? (
                  <div className="text-xs space-y-1">
                    <p>
                      <span className="text-ultrion-text-muted">Vendor:</span> {txn.vendor_name}
                    </p>
                    <p>
                      <span className="text-ultrion-text-muted">Status:</span> {txn.status}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-ultrion-text-muted">Could not load transaction.</p>
                )}
              </section>

              <section>
                <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-2">Documents</h4>
                <ul className="text-xs space-y-1 max-h-32 overflow-y-auto">
                  {docs.length === 0 && <li className="text-ultrion-text-muted">No documents</li>}
                  {docs.map((d) => (
                    <li key={d.id} className="truncate border border-ultrion-border rounded-lg px-2 py-1 bg-white">
                      {d.document_type} · {d.original_name}
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : (
            <section className="rounded-xl border border-ultrion-border p-4 bg-ultrion-bg/30">
              <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-2">Document approval</h4>
              <p className="text-xs text-ultrion-text-secondary">
                {task.transaction_label || 'Repository document'} — stage: {task.stage_name}
              </p>
            </section>
          )}

          <section>
            <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-2">Workflow history</h4>
            <div className="text-xs space-y-2 max-h-40 overflow-y-auto">
              {(histQ.data?.events ?? []).map((ev, i) => (
                <div key={i} className="border-l-2 border-ultrion-accent/40 pl-2">
                  <span className="font-bold">{ev.action.replace(/_/g, ' ')}</span>
                  <span className="text-ultrion-text-muted"> · {fmt(ev.at)}</span>
                  {ev.comment && <p className="text-ultrion-text-secondary italic mt-0.5">&ldquo;{ev.comment}&rdquo;</p>}
                </div>
              ))}
              {histQ.isLoading && <Loader2 className="animate-spin" size={14} />}
            </div>
          </section>

          <section>
            <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Comment</label>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              className="mt-2 w-full rounded-xl border border-ultrion-border bg-ultrion-bg px-3 py-2 text-sm outline-none focus:border-ultrion-accent"
              placeholder={task.status === 'pending' ? 'Add context for approvers…' : 'Read-only task'}
              disabled={task.status !== 'pending'}
            />
          </section>
        </div>
        {task.status === 'pending' && (
          <div className="px-6 py-4 border-t border-ultrion-border bg-ultrion-bg/40 flex flex-wrap gap-2 justify-end shrink-0">
            <button
              type="button"
              onClick={() => commentM.mutate()}
              disabled={!comment.trim() || commentM.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-ultrion-border bg-white text-xs font-bold disabled:opacity-40"
            >
              <MessageSquare size={14} />
              Comment
            </button>
            <button
              type="button"
              onClick={() => approveM.mutate()}
              disabled={approveM.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold disabled:opacity-40"
            >
              <ThumbsUp size={14} />
              Approve
            </button>
            <button
              type="button"
              onClick={() => {
                if (!comment.trim()) {
                  toast.error('Rejection requires a comment');
                  return;
                }
                rejectM.mutate();
              }}
              disabled={rejectM.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold disabled:opacity-40"
            >
              <ThumbsDown size={14} />
              Reject
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
