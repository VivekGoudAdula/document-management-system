import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Loader2 } from 'lucide-react';
import { superAdminService } from '../../services/superAdminService';

export default function SuperAdminPlatformAnalyticsPage() {
  const analyticsQ = useQuery({
    queryKey: ['super-admin', 'analytics'],
    queryFn: () => superAdminService.analyticsOverview(),
  });

  const deptData = useMemo(
    () =>
      (analyticsQ.data?.documents_by_department ?? []).map((r: { department?: string; count?: number }) => ({
        name: r.department || '—',
        count: Number(r.count ?? 0),
      })),
    [analyticsQ.data?.documents_by_department],
  );

  if (analyticsQ.isLoading) {
    return (
      <div className="flex gap-2 text-ultrion-text-muted">
        <Loader2 className="animate-spin" size={18} /> Loading platform analytics…
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-8">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Platform analytics</h2>
        <p className="text-sm text-ultrion-text-secondary mt-1">Cross-tenant repository and workflow signals.</p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="enterprise-card p-4">
          <p className="text-xs uppercase text-ultrion-text-muted font-bold">Companies</p>
          <p className="text-2xl font-bold mt-1">{analyticsQ.data?.total_companies ?? 0}</p>
        </div>
        <div className="enterprise-card p-4">
          <p className="text-xs uppercase text-ultrion-text-muted font-bold">Employees</p>
          <p className="text-2xl font-bold mt-1">{analyticsQ.data?.total_employees ?? 0}</p>
        </div>
        <div className="enterprise-card p-4">
          <p className="text-xs uppercase text-ultrion-text-muted font-bold">Documents</p>
          <p className="text-2xl font-bold mt-1">{analyticsQ.data?.total_repository_documents ?? 0}</p>
        </div>
        <div className="enterprise-card p-4">
          <p className="text-xs uppercase text-ultrion-text-muted font-bold">Active workflows</p>
          <p className="text-2xl font-bold mt-1">{analyticsQ.data?.active_workflows ?? 0}</p>
        </div>
      </div>
      <div className="enterprise-card p-6">
        <h3 className="text-sm font-bold mb-4">Documents by department (all tenants)</h3>
        <div className="h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={deptData.length ? deptData : [{ name: 'No data', count: 0 }]}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" fill="#1e3a5f" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
