import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Upload, Activity, ShieldCheck, PackageSearch } from 'lucide-react';
import ProcurementPage from '../procurement/ProcurementPage';
import { adminService } from '../../services/adminService';

export default function AdminProcurementPage() {
  const statsQ = useQuery({ queryKey: ['admin', 'stats'], queryFn: () => adminService.getStats() });

  const cards = [
    {
      label: 'Total procurement workspaces',
      value: statsQ.data?.total_procurement_transactions ?? '—',
      icon: PackageSearch,
    },
    { label: 'Upload monitoring', value: 'Live', sub: 'Ingest telemetry', icon: Upload },
    { label: 'Workflow visibility', value: 'Active', sub: 'Status transitions', icon: Activity },
    { label: 'Compliance posture', value: 'OK', sub: 'Policy checks', icon: ShieldCheck },
  ];

  return (
    <div className="flex flex-col">
      <div className="px-8 pt-8 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="enterprise-card p-4 flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent shrink-0">
              <c.icon size={18} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">{c.label}</p>
              <p className="text-xl font-semibold text-ultrion-text-primary mt-1 tabular-nums">{c.value}</p>
              {c.sub && <p className="text-[10px] text-ultrion-text-muted mt-1">{c.sub}</p>}
            </div>
          </div>
        ))}
      </div>
      <ProcurementPage />
    </div>
  );
}
