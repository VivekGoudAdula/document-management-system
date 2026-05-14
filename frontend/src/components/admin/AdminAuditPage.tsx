import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Download,
  Eye,
  Loader2,
  Search,
  Shield,
  Upload,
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
import { auditService, type AuditLogRow, type AuditTimelineItem } from '../../services/auditService';
import { extractApiError } from '../../lib/axios';

const COLORS = ['#1e3a5f', '#2563eb', '#64748b', '#0d9488', '#b45309', '#991b1b', '#334155'];

export default function AdminAuditPage() {
  const [page, setPage] = useState(1);
  const [eventType, setEventType] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [status, setStatus] = useState('');
  const [detail, setDetail] = useState<AuditLogRow | null>(null);
  const [timelineTxn, setTimelineTxn] = useState<string | null>(null);

  const dashQ = useQuery({ queryKey: ['audit', 'dashboard'], queryFn: () => auditService.getDashboard() });
  const logsQ = useQuery({
    queryKey: ['audit', 'logs', page, eventType, transactionId, status],
    queryFn: () =>
      auditService.getLogs({
        page,
        page_size: 20,
        event_type: eventType || undefined,
        transaction_id: transactionId.trim() || undefined,
        status: status || undefined,
      }),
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

  const exportCsv = async () => {
    try {
      const blob = await auditService.exportBlob(
        {
          event_type: eventType || undefined,
          transaction_id: transactionId.trim() || undefined,
          status: status || undefined,
        },
        'csv',
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'audit_export.csv';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Export ready');
    } catch (e) {
      toast.error(extractApiError(e, 'Export failed'));
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Audit trail</h2>
          <p className="text-sm text-ultrion-text-secondary mt-1">
            Immutable governance log across procurement, workflows, and security.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-ultrion-border bg-white text-sm font-bold text-ultrion-text-primary hover:border-ultrion-accent shrink-0"
        >
          <Download size={18} />
          Export CSV
        </button>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          { label: 'Total events', value: dashQ.data?.total_events ?? '—', icon: Activity },
          { label: 'Upload actions', value: dashQ.data?.upload_actions ?? '—', icon: Upload },
          { label: 'Approval actions', value: dashQ.data?.approval_actions ?? '—', icon: Shield },
          { label: 'Security events', value: dashQ.data?.security_events ?? '—', icon: User },
        ].map((c) => (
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

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="enterprise-card p-6">
          <h3 className="text-sm font-bold text-ultrion-text-primary mb-4 flex items-center gap-2">
            <BarChart3 size={16} />
            Activity by day
          </h3>
          <div className="h-[280px] w-full">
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
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={100}>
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

      <div className="enterprise-card p-5 flex flex-col lg:flex-row flex-wrap gap-4 lg:items-end">
        <div className="flex-1 min-w-[180px]">
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Event type</label>
          <input
            value={eventType}
            onChange={(e) => {
              setPage(1);
              setEventType(e.target.value);
            }}
            placeholder="e.g. document_upload"
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm"
          />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Transaction (Mongo id)</label>
          <input
            value={transactionId}
            onChange={(e) => {
              setPage(1);
              setTransactionId(e.target.value);
            }}
            placeholder="Procurement ObjectId…"
            className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm font-mono text-xs"
          />
        </div>
        <div className="w-full sm:w-40">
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
          <table className="w-full border-collapse min-w-[960px]">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header">Timestamp</th>
                <th className="table-header">Event</th>
                <th className="table-header">User</th>
                <th className="table-header">Entity</th>
                <th className="table-header">Transaction</th>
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
                    <td className="table-cell text-sm font-semibold">{row.event_type.replace(/_/g, ' ')}</td>
                    <td className="table-cell text-xs">
                      <div className="font-medium">{row.performed_by?.name || '—'}</div>
                      <div className="text-ultrion-text-muted">{row.performed_by?.role}</div>
                    </td>
                    <td className="table-cell text-xs font-mono">
                      {row.entity_type}
                      {row.entity_id ? (
                        <span className="text-ultrion-text-muted"> · {String(row.entity_id).slice(0, 8)}…</span>
                      ) : null}
                    </td>
                    <td className="table-cell text-xs font-mono">
                      {row.transaction_id ? `${row.transaction_id.slice(0, 10)}…` : '—'}
                    </td>
                    <td className="table-cell">
                      <span className="text-[10px] font-bold uppercase px-2 py-1 rounded-md border border-ultrion-border bg-ultrion-bg">
                        {row.status}
                      </span>
                    </td>
                    <td className="table-cell text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => setDetail(row)}
                        className="text-xs font-bold text-ultrion-accent hover:underline inline-flex items-center gap-1"
                      >
                        <Eye size={14} />
                        Details
                      </button>
                      {row.transaction_id ? (
                        <button
                          type="button"
                          onClick={() => setTimelineTxn(row.transaction_id as string)}
                          className="text-xs font-bold text-ultrion-navy hover:underline inline-flex items-center gap-1"
                        >
                          <Search size={14} />
                          Timeline
                        </button>
                      ) : null}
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

      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
          <div className="bg-white w-full max-w-lg max-h-[85vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-ultrion-border flex justify-between items-center">
              <h3 className="text-lg font-semibold">Audit detail</h3>
              <button type="button" onClick={() => setDetail(null)} className="p-2 text-ultrion-text-muted hover:bg-ultrion-bg rounded-lg">
                <X size={20} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-sm">
              <p>
                <span className="text-ultrion-text-muted">Event:</span> <span className="font-bold">{detail.event_type}</span>
              </p>
              <p>
                <span className="text-ultrion-text-muted">Entity:</span> {detail.entity_type} / {detail.entity_id || '—'}
              </p>
              <p>
                <span className="text-ultrion-text-muted">Transaction:</span>{' '}
                <span className="font-mono text-xs">{detail.transaction_id || '—'}</span>
              </p>
              <pre className="text-xs bg-ultrion-bg rounded-xl p-3 border border-ultrion-border overflow-x-auto">
                {JSON.stringify(detail.metadata, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}

      {timelineTxn && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-ultrion-border flex justify-between items-center shrink-0">
              <div>
                <h3 className="text-lg font-semibold">Forensic timeline</h3>
                <p className="text-xs text-ultrion-text-muted mt-0.5 font-mono">{timelineQ.data?.public_transaction_id || timelineTxn}</p>
              </div>
              <button type="button" onClick={() => setTimelineTxn(null)} className="p-2 rounded-lg hover:bg-ultrion-bg">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {timelineQ.isLoading && (
                <p className="text-sm text-ultrion-text-muted flex items-center gap-2 py-8">
                  <Loader2 className="animate-spin" size={18} />
                  Building timeline…
                </p>
              )}
              {!timelineQ.isLoading &&
                (timelineQ.data?.items ?? []).map((item: AuditTimelineItem, idx: number) => (
                  <div key={idx} className="relative pl-6 border-l border-ultrion-border">
                    <span className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full border-2 border-white bg-ultrion-accent shadow" />
                    <p className="text-[10px] font-bold text-ultrion-text-muted uppercase">{item.source}</p>
                    <p className="text-sm font-bold text-ultrion-text-primary">{item.label}</p>
                    <p className="text-xs text-ultrion-text-secondary">
                      {item.timestamp ? format(new Date(item.timestamp), 'MMM d, yyyy HH:mm:ss') : '—'}
                    </p>
                    {Object.keys(item.metadata || {}).length > 0 && (
                      <p className="text-[11px] text-ultrion-text-muted mt-1">{JSON.stringify(item.metadata)}</p>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
