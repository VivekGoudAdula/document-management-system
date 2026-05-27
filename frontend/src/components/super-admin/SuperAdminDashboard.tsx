import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, FileText, Loader2, Users, Workflow } from 'lucide-react';
import { superAdminService } from '../../services/superAdminService';

export default function SuperAdminDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['super-admin', 'stats'],
    queryFn: () => superAdminService.stats(),
  });

  const cards = [
    { label: 'Active companies', value: data?.total_companies ?? '—', icon: Building2 },
    { label: 'Platform users', value: data?.total_users ?? '—', icon: Users },
    { label: 'Company admins', value: data?.company_admins ?? '—', icon: Users },
    { label: 'Repository documents', value: data?.total_documents ?? '—', icon: FileText },
    { label: 'Active workflows', value: data?.active_workflows ?? '—', icon: Workflow },
  ];

  return (
    <div className="w-full min-w-0 space-y-8">
      <header>
        <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">Platform</p>
        <h1 className="text-2xl font-bold text-ultrion-text">Global dashboard</h1>
        <p className="text-sm text-ultrion-text-muted mt-1">
          Ultrion platform owner view — tenant onboarding and global governance.
        </p>
      </header>

      {isLoading ? (
        <div className="flex items-center gap-2 text-ultrion-text-muted">
          <Loader2 className="animate-spin" size={18} /> Loading platform metrics…
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <div
                key={c.label}
                className="rounded-xl border border-ultrion-border bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-ultrion-text-muted">{c.label}</p>
                    <p className="mt-2 text-3xl font-bold text-ultrion-text">{c.value}</p>
                  </div>
                  <Icon className="text-ultrion-accent" size={22} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
