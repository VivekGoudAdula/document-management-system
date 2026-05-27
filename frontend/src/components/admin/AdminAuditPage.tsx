import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Download,
  Loader2,
  Pencil,
  Share2,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { auditService, type AuditLogRow } from '../../services/auditService';
import TableRowActions from '../common/TableRowActions';
import AuditDetailModal from '../audit/AuditDetailModal';
import AuditTimeline from '../audit/AuditTimeline';
import DocumentActivityDrawer from '../audit/DocumentActivityDrawer';
import { EVENT_CATEGORIES } from '../../lib/auditEventUi';
import { extractApiError } from '../../lib/axios';

const COLORS = ['#1e3a5f', '#2563eb', '#64748b', '#0d9488', '#b45309', '#991b1b', '#334155'];

export default function AdminAuditPage() {
  const [page, setPage] = useState(1);
  const [eventCategory, setEventCategory] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [detail, setDetail] = useState<AuditLogRow | null>(null);
  const [timelineTxn, setTimelineTxn] = useState<string | null>(null);
  const [activityDocId, setActivityDocId] = useState<string | null>(null);

  const filterParams = useMemo(
    () => ({
      event_category: eventCategory || undefined,
      status: status || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
    }),
    [eventCategory, status, dateFrom, dateTo],
  );

  const dashQ = useQuery({ queryKey: ['audit', 'dashboard'], queryFn: () => auditService.getDashboard() });
  const logsQ = useQuery({
    queryKey: ['audit', 'logs', page, filterParams],
    queryFn: () => auditService.getLogs({ page, page_size: 20, ...filterParams }),
  });
  const timelineQ = useQuery({
    queryKey: ['audit', 'timeline', timelineTxn],
    queryFn: () => auditService.getTimeline(timelineTxn as string),
    enabled: Boolean(timelineTxn),
  });

  const pieData = useMemo(() => {
    const rows = dashQ.data?.event_distribution ?? [];
    return rows.length ? rows : [{ name: 'No data', count: 1 }];
  }, [dashQ.data?.event_distribution]);

  const exportFile = async (fmt: 'csv' | 'pdf') => {
    try {
      const blob = await auditService.exportBlob(filterParams, fmt);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fmt === 'pdf' ? 'audit_export.pdf' : 'audit_export.csv';
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Export (${fmt.toUpperCase()}) ready`);
    } catch (e) {
      toast.error(extractApiError(e, 'Export failed'));
    }
  };

  const openTimeline = (row: AuditLogRow) => {
    if (row.document_id) {
      setActivityDocId(row.document_id);
      return;
    }
    if (row.transaction_id) {
      setTimelineTxn(row.transaction_id);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Audit trail</h2>
          <p className="text-sm text-ultrion-text-secondary mt-1">
            Immutable governance log — append-only, compliance-grade activity across the platform.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportFile('csv')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-ultrion-border bg-white text-sm font-bold text-ultrion-text-primary hover:border-ultrion-accent"
          >
            <Download size={18} />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportFile('pdf')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-ultrion-border bg-ultrion-navy text-sm font-bold text-white hover:bg-ultrion-navy/90"
          >
            <Download size={18} />
            Export PDF
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          { label: 'Total events', value: dashQ.data?.total_events ?? '—', icon: Activity },
          { label: 'Downloads', value: dashQ.data?.download_actions ?? '—', icon: Download },
          { label: 'Shares', value: dashQ.data?.share_actions ?? '—', icon: Share2 },
          { label: 'Edited docs', value: dashQ.data?.edit_actions ?? '—', icon: Pencil },
          { label: 'Deleted docs', value: dashQ.data?.delete_actions ?? '—', icon: Trash2 },
          { label: 'Version uploads', value: dashQ.data?.version_upload_actions ?? '—', icon: Activity },
          { label: 'Version restores', value: dashQ.data?.version_restore_actions ?? '—', icon: Activity },
          { label: 'Failed access', value: dashQ.data?.failed_access_attempts ?? dashQ.data?.security_events ?? '—', icon: User },
        ].map((c) => (
          <div key={c.label} className="enterprise-card p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">{c.label}</p>
                <p className="text-2xl font-semibold text-ultrion-text-primary mt-2 tabular-nums">{c.value}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent shrink-0">
                <c.icon size={20} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="enterprise-card p-6">
          <h3 className="text-sm font-bold text-ultrion-text-primary mb-4 flex items-center gap-2">
            <BarChart3 size={16} />
            Activity by day
          </h3>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dashQ.data?.activity_by_day ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 10 }} stroke="#64748b" allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
                <Bar dataKey="count" fill="#1e3a5f" radius={[6, 6, 0, 0]} name="Events" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="enterprise-card p-6">
          <h3 className="text-sm font-bold text-ultrion-text-primary mb-4">Event distribution</h3>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={90}>
                  {pieData.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Legend />
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="enterprise-card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Event category</label>
          <select
            value={eventCategory}
            onChange={(e) => {
              setPage(1);
              setEventCategory(e.target.value);
            }}
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
          >
            {EVENT_CATEGORIES.map((c) => (
              <option key={c.value || 'all'} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">From</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setPage(1);
              setDateFrom(e.target.value);
            }}
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">To</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setPage(1);
              setDateTo(e.target.value);
            }}
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Status</label>
          <select
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-white px-3 text-sm"
          >
            <option value="">All</option>
            <option value="success">Success</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[1100px]">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header">Timestamp</th>
                <th className="table-header">Event</th>
                <th className="table-header">User</th>
                <th className="table-header">Department</th>
                <th className="table-header">Document</th>
                <th className="table-header">Status</th>
                <th className="table-header text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {logsQ.isLoading && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-sm text-ultrion-text-muted">
                    <Loader2 className="inline animate-spin mr-2" size={16} />
                    Loading…
                  </td>
                </tr>
              )}
              {!logsQ.isLoading &&
                (logsQ.data?.items ?? []).map((row) => (
                  <tr key={row.id} className="border-b border-ultrion-border hover:bg-ultrion-accent/[0.04]">
                    <td className="table-cell text-xs text-ultrion-text-secondary whitespace-nowrap">
                      {row.timestamp ? format(new Date(row.timestamp), 'MMM d, yyyy HH:mm') : '—'}
                    </td>
                    <td className="table-cell">
                      <div className="text-sm font-semibold">{(row.message || row.event_type).replace(/_/g, ' ')}</div>
                      <div className="text-[10px] text-ultrion-text-muted uppercase">{row.event_category}</div>
                    </td>
                    <td className="table-cell text-xs">
                      <div className="font-medium">{row.performed_by?.name || '—'}</div>
                      <div className="text-ultrion-text-muted">{row.performed_by?.role}</div>
                    </td>
                    <td className="table-cell text-xs font-mono text-ultrion-text-muted">
                      {row.department_id ? `${String(row.department_id).slice(0, 8)}…` : '—'}
                    </td>
                    <td className="table-cell text-xs">
                      <div className="truncate max-w-[140px]">{row.target_entity?.entity_name || '—'}</div>
                      {row.document_id ? (
                        <span className="font-mono text-[10px] text-ultrion-text-muted">{String(row.document_id).slice(0, 8)}…</span>
                      ) : null}
                    </td>
                    <td className="table-cell">
                      <span className="text-[10px] font-bold uppercase px-2 py-1 rounded-md border border-ultrion-border bg-ultrion-bg">
                        {row.status}
                      </span>
                    </td>
                    <td className="table-cell text-right">
                      <div className="flex flex-col items-end gap-1">
                        <TableRowActions editLabel="View" onEdit={() => setDetail(row)} onDelete={() => {}} hideDelete />
                        {(row.document_id || row.transaction_id) && (
                          <button
                            type="button"
                            onClick={() => openTimeline(row)}
                            className="text-[10px] font-bold text-ultrion-navy hover:underline"
                          >
                            Timeline
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="p-4 bg-ultrion-bg/30 border-t border-ultrion-border flex justify-between text-[11px] font-bold text-ultrion-text-muted uppercase tracking-widest">
          <span>
            Page {page} · {logsQ.data?.total ?? 0} total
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
              disabled={logsQ.data && page * (logsQ.data.page_size || 20) >= (logsQ.data.total || 0)}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-2 rounded-xl border border-ultrion-border bg-white text-xs font-bold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <AuditDetailModal row={detail} onClose={() => setDetail(null)} />

      {timelineTxn && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-ultrion-border flex justify-between items-center shrink-0">
              <div>
                <h3 className="text-lg font-semibold">Forensic timeline</h3>
                <p className="text-xs text-ultrion-text-muted mt-0.5 font-mono">
                  {timelineQ.data?.public_transaction_id || timelineQ.data?.document_title || timelineTxn}
                </p>
              </div>
              <button type="button" onClick={() => setTimelineTxn(null)} className="p-2 rounded-lg hover:bg-ultrion-bg">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <AuditTimeline items={timelineQ.data?.items ?? []} loading={timelineQ.isLoading} />
            </div>
          </div>
        </div>
      )}

      <DocumentActivityDrawer
        isOpen={Boolean(activityDocId)}
        documentId={activityDocId}
        onClose={() => setActivityDocId(null)}
      />
    </div>
  );
}
