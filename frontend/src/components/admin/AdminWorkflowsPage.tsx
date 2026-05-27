import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  Activity,
  Ban,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  FileStack,
  GitBranch,
  Loader2,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCog,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { workflowService, type AdminWorkflowRow, type WorkflowHistoryResponse, type WorkflowTemplate } from '../../services/workflowService';
import { adminService } from '../../services/adminService';
import { companyService } from '../../services/companyService';
import { extractApiError } from '../../lib/axios';
import { cn } from '../../lib/utils';
import TableRowActions from '../common/TableRowActions';

function fmt(ts: string | null | undefined) {
  if (!ts) return '—';
  try {
    return format(new Date(ts), 'MMM d, yyyy HH:mm');
  } catch {
    return '—';
  }
}

export default function AdminWorkflowsPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [detailRow, setDetailRow] = useState<AdminWorkflowRow | null>(null);
  const [reassignTaskId, setReassignTaskId] = useState<string | null>(null);
  const [assigneePick, setAssigneePick] = useState('');

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplActivate, setTplActivate] = useState(true);
  const [approverCompanyId, setApproverCompanyId] = useState('');
  const [tplStages, setTplStages] = useState<{ key: string; stage_name: string; assigned_user_id: string }[]>([
    { key: 's1', stage_name: 'Manager review', assigned_user_id: '' },
  ]);

  const companiesQ = useQuery({
    queryKey: ['admin', 'companies', 'workflow-picker'],
    queryFn: () => companyService.list(),
    enabled: createModalOpen,
    staleTime: 60_000,
  });

  const approversQ = useQuery({
    queryKey: ['workflows', 'approver-directory', approverCompanyId],
    queryFn: () => workflowService.getApproverDirectory(approverCompanyId || undefined),
    enabled: createModalOpen,
    staleTime: 30_000,
  });

  const approverGroups = useMemo(() => {
    const d = approversQ.data;
    return { employees: d?.employees ?? [], admins: d?.administrators ?? [] };
  }, [approversQ.data]);

  const templatesQ = useQuery({
    queryKey: ['workflows', 'templates', 'dms'],
    queryFn: () => workflowService.getTemplates(false, true),
    enabled: templatesModalOpen,
  });

  const createTplM = useMutation({
    mutationFn: () => {
      const all = [...approverGroups.employees, ...approverGroups.admins];
      return workflowService.createTemplate({
        name: tplName.trim(),
        description: tplDesc.trim(),
        activate_for_procurement: tplActivate,
        stages: tplStages.map((s) => {
          const p = all.find((x) => x.id === s.assigned_user_id);
          return {
            stage_name: s.stage_name.trim(),
            assigned_role: p?.role === 'admin' ? 'admin' : 'employee',
            assigned_user_id: s.assigned_user_id,
          };
        }),
      });
    },
    onSuccess: async () => {
      toast.success('Workflow template saved');
      setTplName('');
      setTplDesc('');
      setTplActivate(true);
      setApproverCompanyId('');
      setTplStages([{ key: `s-${Date.now()}`, stage_name: 'Manager review', assigned_user_id: '' }]);
      setCreateModalOpen(false);
      await qc.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Save failed')),
  });

  const activateTplM = useMutation({
    mutationFn: (id: string) => workflowService.activateTemplate(id),
    onSuccess: async () => {
      toast.success('Active procurement workflow updated');
      await qc.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Activation failed')),
  });

  React.useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const summaryQ = useQuery({ queryKey: ['workflows', 'admin', 'summary'], queryFn: () => workflowService.adminSummary() });
  const listQ = useQuery({
    queryKey: ['workflows', 'admin', 'instances', page, status, debounced],
    queryFn: () =>
      workflowService.adminInstances({
        page,
        page_size: 15,
        status: status || undefined,
        search: debounced || undefined,
      }),
  });

  const historyQ = useQuery({
    queryKey: ['workflows', 'history', detailRow?.instance.transaction_id],
    queryFn: () => workflowService.getWorkflowHistory(detailRow!.instance.transaction_id),
    enabled: Boolean(detailRow?.instance.transaction_id),
  });

  const usersQ = useQuery({
    queryKey: ['admin', 'users', 'workflow-reassign'],
    queryFn: () => adminService.listUsers({ role: 'employee' }),
    enabled: Boolean(reassignTaskId),
  });

  const reassignM = useMutation({
    mutationFn: () => workflowService.adminReassign(reassignTaskId!, assigneePick),
    onSuccess: async () => {
      toast.success('Task reassigned');
      setReassignTaskId(null);
      setAssigneePick('');
      await qc.invalidateQueries({ queryKey: ['workflows'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Reassign failed')),
  });

  const forceApproveM = useMutation({
    mutationFn: ({ taskId, comment }: { taskId: string; comment: string }) => workflowService.adminForceApprove(taskId, comment),
    onSuccess: async () => {
      toast.success('Task force-approved');
      await qc.invalidateQueries({ queryKey: ['workflows'] });
      await qc.invalidateQueries({ queryKey: ['procurement'] });
      setDetailRow(null);
    },
    onError: (e) => toast.error(extractApiError(e, 'Action failed')),
  });

  const cancelM = useMutation({
    mutationFn: (instanceId: string) => workflowService.adminCancelInstance(instanceId),
    onSuccess: async () => {
      toast.success('Workflow cancelled');
      await qc.invalidateQueries({ queryKey: ['workflows'] });
      await qc.invalidateQueries({ queryKey: ['procurement'] });
      setDetailRow(null);
    },
    onError: (e) => toast.error(extractApiError(e, 'Cancel failed')),
  });

  const s = summaryQ.data;
  const cards = useMemo(
    () => [
      { label: 'Total active', value: s?.active_workflow_instances ?? '—', icon: GitBranch },
      { label: 'Pending review', value: s?.pending_approvals ?? '—', icon: CircleDot },
      { label: 'Approved today', value: s?.approved_tasks_today ?? '—', icon: CheckCircle2 },
      { label: 'Rejected', value: s?.rejected_workflows ?? '—', icon: XCircle },
    ],
    [s],
  );

  const pendingTaskForDetail = useMemo(() => {
    const h = historyQ.data;
    if (!h?.tasks?.length) return null;
    return [...h.tasks].reverse().find((t) => t.status === 'pending') ?? null;
  }, [historyQ.data]);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
        <div className="min-w-0 space-y-1">
          <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Document workflow operations</h2>
          <p className="text-sm text-ultrion-text-secondary">Live approval instances, document pipelines, and SLAs.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-ultrion-navy text-white text-sm font-bold shadow-sm hover:opacity-95 transition-opacity"
          >
            <Plus size={18} />
            New workflow
          </button>
          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-ultrion-border bg-white text-sm font-bold text-ultrion-text-primary hover:border-ultrion-accent transition-colors"
          >
            <FileStack size={18} />
            Document templates
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="enterprise-card p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">{c.label}</p>
                <p className="text-3xl font-semibold text-ultrion-text-primary mt-2 tabular-nums">{c.value}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent shrink-0">
                <c.icon size={20} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="enterprise-card p-5 flex flex-col lg:flex-row gap-4 lg:items-end">
        <div className="flex-1 min-w-0 max-w-md">
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Search transaction</label>
          <div className="relative mt-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted pointer-events-none" size={16} />
            <input
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Public PROC id or vendor match…"
              className="w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg pl-10 pr-3 text-sm outline-none focus:border-ultrion-accent"
            />
          </div>
        </div>
        <div className="w-full sm:w-52 shrink-0">
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Instance status</label>
          <select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white pl-3 pr-10 text-sm appearance-none bg-[length:1rem] bg-[right_0.65rem_center] bg-no-repeat"
            style={{
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`,
            }}
          >
            <option value="">All</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[1100px]">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header">Workflow</th>
                <th className="table-header">Transaction</th>
                <th className="table-header">Current stage</th>
                <th className="table-header">Assigned user</th>
                <th className="table-header">Status</th>
                <th className="table-header">Started</th>
                <th className="table-header">Last activity</th>
                <th className="table-header text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {listQ.isLoading && (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-sm text-ultrion-text-muted">
                    <Loader2 className="inline animate-spin mr-2" size={16} />
                    Loading workflows…
                  </td>
                </tr>
              )}
              {!listQ.isLoading &&
                (listQ.data?.items ?? []).map((row: AdminWorkflowRow) => (
                  <tr key={row.instance.id} className="hover:bg-ultrion-accent/[0.04] border-b border-ultrion-border">
                    <td className="table-cell font-mono text-xs text-ultrion-accent">{row.instance.id.slice(-8)}</td>
                    <td className="table-cell">
                      <div className="font-semibold text-sm">{row.transaction_id_label || '—'}</div>
                      <div className="text-xs text-ultrion-text-muted">{row.vendor_name}</div>
                    </td>
                    <td className="table-cell text-sm">{row.current_stage_name || '—'}</td>
                    <td className="table-cell text-sm">{row.assigned_user_name}</td>
                    <td className="table-cell">
                      <span className="text-[10px] font-bold uppercase px-2 py-1 rounded-md border border-ultrion-border bg-ultrion-bg">
                        {row.instance.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="table-cell text-xs text-ultrion-text-secondary">{fmt(row.instance.started_at)}</td>
                    <td className="table-cell text-xs text-ultrion-text-secondary">{fmt(row.last_activity)}</td>
                    <td className="table-cell text-right">
                      <TableRowActions
                        editLabel="View"
                        onEdit={() => setDetailRow(row)}
                        onDelete={() => {
                          if (row.instance.status === 'completed' || row.instance.status === 'cancelled') return;
                          if (!window.confirm('Cancel this workflow instance?')) return;
                          cancelM.mutate(row.instance.id);
                        }}
                        deleteLabel="Cancel"
                        disableDelete={row.instance.status === 'completed' || row.instance.status === 'cancelled'}
                      />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!listQ.isLoading && (listQ.data?.items?.length ?? 0) === 0 && (
          <div className="px-6 py-16 text-center text-sm text-ultrion-text-muted">No workflow instances match your filters.</div>
        )}
        <div className="p-4 bg-ultrion-bg/30 border-t border-ultrion-border flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 text-[11px] font-bold text-ultrion-text-muted uppercase tracking-widest">
          <span>
            Page {page} · {listQ.data?.total ?? 0} total
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-2 rounded-xl border border-ultrion-border bg-white text-xs font-bold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={listQ.data && page * (listQ.data.page_size || 15) >= (listQ.data.total || 0)}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-2 rounded-xl border border-ultrion-border bg-white text-xs font-bold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white w-full max-w-6xl max-h-[90vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-ultrion-border flex items-center justify-between gap-4 shrink-0">
              <h3 className="text-lg font-semibold text-ultrion-text-primary">Create workflow</h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-2 rounded-lg text-ultrion-text-muted hover:bg-ultrion-bg hover:text-ultrion-text-primary"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,340px)_1fr] gap-6 xl:gap-8">
                <div className="space-y-4 min-w-0">
                  <div>
                    <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Workflow name</label>
                    <input
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      placeholder="e.g. Standard procurement approval"
                      className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Description</label>
                    <textarea
                      value={tplDesc}
                      onChange={(e) => setTplDesc(e.target.value)}
                      rows={3}
                      placeholder="Optional notes"
                      className="mt-2 w-full rounded-xl border border-ultrion-border bg-ultrion-bg px-3 py-2 text-sm outline-none focus:border-ultrion-accent"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Organization</label>
                    <select
                      value={approverCompanyId}
                      onChange={(e) => setApproverCompanyId(e.target.value)}
                      className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg pl-3 pr-10 text-sm outline-none focus:border-ultrion-accent appearance-none bg-[length:1rem] bg-[right_0.65rem_center] bg-no-repeat"
                      style={{
                        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`,
                      }}
                    >
                      <option value="">All organizations</option>
                      {(companiesQ.data?.items ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.company_name} ({c.company_code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tplActivate}
                      onChange={(e) => setTplActivate(e.target.checked)}
                      className="mt-1 rounded border-ultrion-border"
                    />
                    <span className="text-sm text-ultrion-text-secondary">
                      <span className="font-bold text-ultrion-text-primary">Use for procurement immediately</span>
                      <span className="text-ultrion-text-muted"> — deactivates other templates.</span>
                    </span>
                  </label>
                </div>
                <div className="space-y-3 min-w-0 xl:min-w-[320px]">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest shrink-0">
                      Levels
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setTplStages((rows) => [
                          ...rows,
                          { key: `s-${Date.now()}-${rows.length}`, stage_name: '', assigned_user_id: '' },
                        ])
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-ultrion-border bg-white text-[11px] font-bold text-ultrion-text-primary hover:border-ultrion-accent shrink-0"
                    >
                      <Plus size={14} />
                      Add level
                    </button>
                  </div>
                  {approversQ.isError && (
                    <p className="text-xs text-red-600 rounded-lg border border-red-200 bg-red-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <span>Could not load approvers.</span>
                      <button
                        type="button"
                        onClick={() => approversQ.refetch()}
                        className="font-bold text-ultrion-accent hover:underline shrink-0"
                      >
                        Retry
                      </button>
                    </p>
                  )}
                  <div className="space-y-3 max-h-[min(52vh,480px)] overflow-y-auto pr-1">
                    {tplStages.map((row, idx) => (
                      <div
                        key={row.key}
                        className="grid grid-cols-1 gap-4 p-4 rounded-xl border border-ultrion-border bg-ultrion-bg/40 xl:grid-cols-[2rem_1fr_1fr_auto] xl:items-start xl:gap-x-4"
                      >
                        <span className="text-[10px] font-bold text-ultrion-text-muted xl:pt-2.5">{idx + 1}.</span>
                        <div className="min-w-0">
                          <label className="block text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-1.5">
                            Stage name
                          </label>
                          <input
                            value={row.stage_name}
                            onChange={(e) =>
                              setTplStages((rows) => rows.map((r) => (r.key === row.key ? { ...r, stage_name: e.target.value } : r)))
                            }
                            placeholder="e.g. Finance review"
                            className="w-full h-11 rounded-lg border border-ultrion-border bg-white px-3 text-sm"
                          />
                        </div>
                        <div className="min-w-0">
                          <label className="block text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-1.5">
                            Approver
                          </label>
                          <div className="relative">
                            <select
                              value={row.assigned_user_id}
                              onChange={(e) =>
                                setTplStages((rows) =>
                                  rows.map((r) => (r.key === row.key ? { ...r, assigned_user_id: e.target.value } : r)),
                                )
                              }
                              disabled={approversQ.isLoading}
                              title={
                                row.assigned_user_id
                                  ? [...approverGroups.employees, ...approverGroups.admins].find((p) => p.id === row.assigned_user_id)
                                      ?.email
                                  : undefined
                              }
                              className="w-full min-w-0 h-11 rounded-lg border border-ultrion-border bg-white pl-3 pr-10 text-sm text-ultrion-text-primary appearance-none bg-[length:1rem] bg-[right_0.65rem_center] bg-no-repeat"
                              style={{
                                backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`,
                              }}
                            >
                              <option value="">{approversQ.isLoading ? 'Loading…' : 'Select approver…'}</option>
                              {approverGroups.employees.length > 0 && (
                                <optgroup label="Employees">
                                  {approverGroups.employees.map((p) => (
                                    <option key={p.id} value={p.id} title={`${p.full_name} · ${p.email}`}>
                                      {p.full_name}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {approverGroups.admins.length > 0 && (
                                <optgroup label="Administrators">
                                  {approverGroups.admins.map((p) => (
                                    <option key={p.id} value={p.id} title={`${p.full_name} · ${p.email}`}>
                                      {p.full_name}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                          </div>
                        </div>
                        <div className="flex justify-end xl:pt-7">
                          <button
                            type="button"
                            disabled={tplStages.length <= 1}
                            onClick={() => setTplStages((rows) => rows.filter((r) => r.key !== row.key))}
                            className="p-2 text-ultrion-text-muted hover:text-red-600 disabled:opacity-30 shrink-0"
                            title="Remove level"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-ultrion-border bg-ultrion-bg/30 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-ultrion-border bg-white text-sm font-bold text-ultrion-text-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  createTplM.isPending ||
                  !tplName.trim() ||
                  tplStages.some((s) => !s.stage_name.trim() || !s.assigned_user_id)
                }
                onClick={() => createTplM.mutate()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-ultrion-navy text-white text-sm font-bold disabled:opacity-40"
              >
                {createTplM.isPending ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                Save workflow
              </button>
            </div>
          </div>
        </div>
      )}

      {templatesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white w-full max-w-3xl max-h-[90vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-ultrion-border flex items-center justify-between gap-4 shrink-0">
              <div>
                <h3 className="text-lg font-semibold text-ultrion-text-primary">Document workflow templates</h3>
                <p className="text-xs text-ultrion-text-muted mt-0.5">Bound to document types — configure new pipelines under Document types.</p>
              </div>
              <button
                type="button"
                onClick={() => setTemplatesModalOpen(false)}
                className="p-2 rounded-lg text-ultrion-text-muted hover:bg-ultrion-bg hover:text-ultrion-text-primary"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {templatesQ.isLoading ? (
                <p className="text-sm text-ultrion-text-muted flex items-center gap-2 py-8">
                  <Loader2 className="animate-spin" size={16} />
                  Loading…
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-ultrion-border">
                  <table className="w-full border-collapse min-w-[640px]">
                    <thead>
                      <tr className="bg-ultrion-bg/50">
                        <th className="table-header">Workflow</th>
                        <th className="table-header">Document type</th>
                        <th className="table-header">Levels</th>
                        <th className="table-header">Active</th>
                        <th className="table-header text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(templatesQ.data?.items ?? []).map((t: WorkflowTemplate) => (
                        <tr key={t.id} className="border-b border-ultrion-border last:border-0">
                          <td className="table-cell align-top">
                            <div className="font-semibold text-sm">{t.workflow_name || t.name}</div>
                            <div className="text-xs text-ultrion-text-muted line-clamp-2">{t.description || '—'}</div>
                          </td>
                          <td className="table-cell text-xs text-ultrion-text-muted align-top">
                            {t.document_type_id ? `…${t.document_type_id.slice(-6)}` : '—'}
                          </td>
                          <td className="table-cell text-xs text-ultrion-text-secondary align-top">
                            <ol className="list-decimal pl-4 space-y-0.5">
                              {((t.levels?.length ? t.levels : t.stages) ?? []).map((st, i) => (
                                <li key={'level_order' in st ? st.level_order : (st as { stage_order?: number }).stage_order ?? i}>
                                  {(st as { assignee_name?: string }).assignee_name ? (
                                    <>
                                      {st.stage_name}
                                      <span className="text-ultrion-text-muted"> — {(st as { assignee_name?: string }).assignee_name}</span>
                                    </>
                                  ) : (
                                    <>
                                      {st.stage_name}
                                      <span className="text-ultrion-text-muted">
                                        {' '}
                                        ({st.assigned_role === 'admin' ? 'Admin pool' : 'Employee pool'})
                                      </span>
                                    </>
                                  )}
                                </li>
                              ))}
                            </ol>
                          </td>
                          <td className="table-cell align-top">
                            {t.is_active ? (
                              <span className="text-[10px] font-bold uppercase px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900">
                                Active
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold uppercase px-2 py-1 rounded-md border border-ultrion-border bg-ultrion-bg text-ultrion-text-muted">
                                Inactive
                              </span>
                            )}
                          </td>
                          <td className="table-cell text-right align-top">
                            <TableRowActions
                              editLabel={t.is_active ? 'Active' : 'Activate'}
                              onEdit={() => {
                                if (!t.is_active) activateTplM.mutate(t.id);
                              }}
                              onDelete={() => {}}
                              hideDelete
                              disableEdit={t.is_active || activateTplM.isPending}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {(templatesQ.data?.items ?? []).length === 0 && (
                    <p className="text-sm text-ultrion-text-muted py-8 px-4">No templates yet. Use New workflow to add one.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {detailRow && (
        <div className="fixed inset-0 z-[90] bg-ultrion-navy/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-3xl max-h-[90vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-ultrion-border flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-ultrion-text-primary">Workflow detail</h3>
                <p className="text-xs text-ultrion-text-muted mt-0.5">
                  {detailRow.transaction_id_label} · {detailRow.vendor_name}
                </p>
              </div>
              <button type="button" className="text-ultrion-text-muted text-sm font-bold" onClick={() => setDetailRow(null)}>
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-8">
              {historyQ.isLoading ? (
                <div className="flex items-center gap-2 text-sm text-ultrion-text-muted py-8">
                  <Loader2 className="animate-spin" size={18} />
                  Loading timeline…
                </div>
              ) : (
                <WorkflowTimeline data={historyQ.data} />
              )}

              <div className="flex flex-wrap gap-2 border-t border-ultrion-border pt-6">
                {pendingTaskForDetail && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setReassignTaskId(pendingTaskForDetail.id);
                        setAssigneePick('');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-ultrion-border bg-white text-xs font-bold"
                    >
                      <UserCog size={14} />
                      Reassign
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const c = window.prompt('Optional comment for force-approve', '') ?? '';
                        if (window.confirm('Force-approve this task?')) {
                          forceApproveM.mutate({ taskId: pendingTaskForDetail.id, comment: c });
                        }
                      }}
                      disabled={forceApproveM.isPending}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-ultrion-navy text-white text-xs font-bold disabled:opacity-40"
                    >
                      <ShieldCheck size={14} />
                      Force approve
                    </button>
                  </>
                )}
                {detailRow.instance.status === 'in_progress' || detailRow.instance.status === 'pending' ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Cancel this workflow? Procurement returns to pending.')) {
                        cancelM.mutate(detailRow.instance.id);
                      }
                    }}
                    disabled={cancelM.isPending}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-bold disabled:opacity-40"
                  >
                    <Ban size={14} />
                    Cancel workflow
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {reassignTaskId && (
        <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-ultrion-border p-6 w-full max-w-md shadow-xl space-y-4">
            <h4 className="text-sm font-bold">Reassign pending task</h4>
            <select
              value={assigneePick}
              onChange={(e) => setAssigneePick(e.target.value)}
              className="w-full min-w-0 h-11 rounded-xl border border-ultrion-border bg-white pl-3 pr-10 text-sm appearance-none bg-[length:1rem] bg-[right_0.65rem_center] bg-no-repeat"
              style={{
                backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`,
              }}
            >
              <option value="">Select employee…</option>
              {(usersQ.data?.items ?? []).map((u) => (
                <option key={u.id} value={u.id} title={u.email}>
                  {u.full_name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" className="text-xs font-bold text-ultrion-text-muted px-3" onClick={() => setReassignTaskId(null)}>
                Cancel
              </button>
              <button
                type="button"
                disabled={!assigneePick || reassignM.isPending}
                onClick={() => reassignM.mutate()}
                className="px-4 py-2 rounded-xl bg-ultrion-navy text-white text-xs font-bold disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function WorkflowTimeline({ data }: { data: WorkflowHistoryResponse | undefined }) {
  if (!data?.instance) {
    return <p className="text-sm text-ultrion-text-muted">No workflow has been started for this transaction.</p>;
  }

  const stages = data.template?.stages ?? [];
  const events = [...(data.instance.events ?? [])].sort((a, b) => {
    const ta = a.at ? new Date(a.at).getTime() : 0;
    const tb = b.at ? new Date(b.at).getTime() : 0;
    return ta - tb;
  });

  return (
    <div className="space-y-6">
      <div>
        <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-3 flex items-center gap-2">
          <Activity size={12} />
          Stage map
        </h4>
        <div className="flex flex-wrap gap-2">
          {stages.map((st, i) => (
            <div
              key={st.stage_order}
              className={cn(
                'px-3 py-2 rounded-xl border text-xs font-bold',
                i + 1 <= (data.instance?.current_stage ?? 0) && data.instance?.status !== 'rejected'
                  ? 'border-ultrion-accent/40 bg-ultrion-accent/5 text-ultrion-text-primary'
                  : 'border-ultrion-border bg-ultrion-bg text-ultrion-text-muted',
              )}
            >
              {st.stage_order}. {st.stage_name}
            </div>
          ))}
        </div>
      </div>

      <div>
        <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">Timeline</h4>
        <div className="relative pl-6 space-y-6 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-ultrion-border">
          {events.map((ev, idx) => (
            <div key={idx} className="relative">
              <span className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full border-2 border-white bg-ultrion-accent shadow" />
              <div className="rounded-xl border border-ultrion-border bg-ultrion-bg/40 p-4">
                <div className="flex justify-between gap-2">
                  <p className="text-xs font-bold text-ultrion-text-primary">{ev.action.replace(/_/g, ' ')}</p>
                  <p className="text-[10px] text-ultrion-text-muted whitespace-nowrap">{fmt(ev.at)}</p>
                </div>
                {ev.stage_name && <p className="text-[11px] text-ultrion-text-secondary mt-1">{ev.stage_name}</p>}
                {ev.comment && <p className="text-xs text-ultrion-text-secondary mt-2 italic">&ldquo;{ev.comment}&rdquo;</p>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-3">Task history</h4>
        <div className="space-y-2">
          {(data.tasks ?? []).map((t) => (
            <div key={t.id} className="flex justify-between gap-4 text-xs border border-ultrion-border rounded-xl px-3 py-2 bg-white">
              <div>
                <span className="font-bold">{t.stage_name}</span>
                <span className="text-ultrion-text-muted"> · {t.assignee_name ?? t.assigned_to}</span>
                {t.comments?.length ? (
                  <p className="text-ultrion-text-secondary mt-1">{t.comments[t.comments.length - 1]?.text}</p>
                ) : null}
              </div>
              <span className="font-bold uppercase text-[10px] shrink-0">{t.status}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
