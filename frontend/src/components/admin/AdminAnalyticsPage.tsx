import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { adminService } from '../../services/adminService';

export default function AdminAnalyticsPage() {
  const analyticsQ = useQuery({ queryKey: ['admin', 'analytics'], queryFn: () => adminService.getAnalyticsOverview() });

  const deptData = useMemo(
    () =>
      (analyticsQ.data?.documents_by_department ?? []).map((r: { department?: string; count?: number }) => ({
        name: r.department || '—',
        count: Number(r.count ?? 0),
      })),
    [analyticsQ.data?.documents_by_department],
  );

  const enterpriseUploads = useMemo(
    () => analyticsQ.data?.enterprise_uploads_by_day ?? [],
    [analyticsQ.data?.enterprise_uploads_by_day],
  );

  const wfDoc = useMemo(() => {
    const d = analyticsQ.data?.document_workflow_status_distribution ?? {};
    return Object.entries(d).map(([name, value]) => ({ name, value: Number(value) }));
  }, [analyticsQ.data?.document_workflow_status_distribution]);

  return (
    <div className="p-8 space-y-8">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Analytics</h2>
        <p className="text-sm text-ultrion-text-secondary mt-1">Repository and workflow signals across configured organizations.</p>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="enterprise-card p-6">
          <h3 className="text-sm font-bold text-ultrion-text-primary mb-4">Documents by department</h3>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptData.length ? deptData : [{ name: 'No data', count: 0 }]}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#64748b" interval={0} angle={-20} textAnchor="end" height={70} />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
                <Bar dataKey="count" fill="#1e3a5f" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="enterprise-card p-6">
          <h3 className="text-sm font-bold text-ultrion-text-primary mb-4">Repository uploads by day</h3>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={enterpriseUploads.length ? enterpriseUploads : [{ date: '—', count: 0 }]}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
                <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <div className="enterprise-card p-6">
        <h3 className="text-sm font-bold text-ultrion-text-primary mb-4">Workflow status on repository documents</h3>
        <div className="h-[260px] w-full max-w-3xl">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={wfDoc.length ? wfDoc : [{ name: 'none', value: 0 }]} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis type="number" tick={{ fontSize: 11 }} stroke="#64748b" />
              <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11 }} stroke="#64748b" />
              <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
              <Bar dataKey="value" fill="#0d9488" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
