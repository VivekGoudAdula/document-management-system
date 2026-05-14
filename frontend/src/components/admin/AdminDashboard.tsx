import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import { Building2, Users, Workflow, FileText, Activity, PackageSearch, Sparkles, Shield, Archive } from 'lucide-react';
import { adminService } from '../../services/adminService';

const COLORS = ['#1e3a5f', '#2563eb', '#64748b', '#0d9488', '#b45309', '#991b1b'];

export default function AdminDashboard() {
  const statsQ = useQuery({ queryKey: ['admin', 'stats'], queryFn: () => adminService.getStats() });
  const analyticsQ = useQuery({ queryKey: ['admin', 'analytics'], queryFn: () => adminService.getAnalyticsOverview() });

  const statusPie = useMemo(() => {
    const dist = analyticsQ.data?.procurement_status_distribution ?? {};
    const rows = Object.entries(dist).map(([name, value]) => ({ name, value: Number(value) }));
    return rows.length > 0 ? rows : [{ name: 'No data', value: 1 }];
  }, [analyticsQ.data?.procurement_status_distribution]);

  const uploads = analyticsQ.data?.uploads_by_day ?? [];
  const workflow = analyticsQ.data?.workflow_activity ?? [];

  const cards = [
    {
      label: 'Active companies',
      value: statsQ.data?.total_companies ?? '—',
      sub: 'Provisioned organizations',
      icon: Building2,
    },
    {
      label: 'Employees',
      value: statsQ.data?.total_employees ?? '—',
      sub: 'Active directory users',
      icon: Users,
    },
    {
      label: 'Active workflows',
      value: statsQ.data?.active_workflows ?? '—',
      sub: 'Operational pipelines',
      icon: Workflow,
    },
    {
      label: 'Repository documents',
      value: statsQ.data?.total_repository_documents ?? statsQ.data?.total_documents ?? '—',
      sub: 'Configured enterprise objects',
      icon: FileText,
    },
    {
      label: 'Legacy procurement workspaces',
      value: statsQ.data?.total_procurement_transactions ?? '—',
      sub: 'Optional legacy module',
      icon: PackageSearch,
    },
    {
      label: 'AI-processed procurement docs',
      value: analyticsQ.data?.ai_processed_documents ?? '—',
      sub: 'Vision pipeline',
      icon: Sparkles,
    },
    {
      label: 'Audit events (30d)',
      value: analyticsQ.data?.audit_activity_count ?? '—',
      sub: 'Governance log volume',
      icon: Activity,
    },
    {
      label: 'Archived documents',
      value: analyticsQ.data?.archive_count ?? '—',
      sub: 'Cold storage objects',
      icon: Archive,
    },
    {
      label: 'Legal hold',
      value: analyticsQ.data?.legal_hold_count ?? '—',
      sub: 'Compliance locks',
      icon: Shield,
    },
    {
      label: 'Retention compliance',
      value:
        analyticsQ.data?.retention_compliance_rate != null
          ? `${analyticsQ.data.retention_compliance_rate}%`
          : '—',
      sub: 'Active vs total policies',
      icon: Shield,
    },
  ];

  return (
    <div className="p-8 space-y-8">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Dashboard</h2>
        <p className="text-sm text-ultrion-text-secondary mt-1">
          System posture, repository throughput, and intelligence signals in one view.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {cards.map((c) => (
          <div key={c.label} className="enterprise-card p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">{c.label}</p>
                <p className="text-3xl font-semibold text-ultrion-text-primary mt-2 tabular-nums">{c.value}</p>
                <p className="text-xs text-ultrion-text-muted mt-2">{c.sub}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent">
                <c.icon size={20} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="enterprise-card p-6">
          <h3 className="text-sm font-bold text-ultrion-text-primary mb-4">Uploads by day</h3>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={uploads}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
                <Bar dataKey="count" fill="#1e3a5f" radius={[6, 6, 0, 0]} name="Uploads" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="enterprise-card p-6">
          <h3 className="text-sm font-bold text-ultrion-text-primary mb-4">Procurement status (legacy module)</h3>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusPie} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100}>
                  {statusPie.map((_, i) => (
                    <Cell key={String(i)} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="enterprise-card p-6">
        <div className="flex items-center gap-2 mb-4">
          <Activity size={16} className="text-ultrion-text-muted" />
          <h3 className="text-sm font-bold text-ultrion-text-primary">Workflow activity</h3>
        </div>
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={workflow} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis type="number" tick={{ fontSize: 11 }} stroke="#64748b" allowDecimals={false} />
              <YAxis type="category" dataKey="action" width={140} tick={{ fontSize: 10 }} stroke="#64748b" />
              <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
              <Bar dataKey="count" fill="#2563eb" radius={[0, 6, 6, 0]} name="Events" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
