import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileUp, ListTodo, Link2, FileText } from 'lucide-react';
import { format } from 'date-fns';
import { employeeService } from '../../services/employeeService';

export default function EmployeeDashboard() {
  const q = useQuery({ queryKey: ['employee', 'dashboard'], queryFn: () => employeeService.getDashboard() });

  const cards = [
    { label: 'My uploads', value: q.data?.my_uploads ?? '—', sub: 'Procurement documents', icon: FileUp },
    { label: 'Pending tasks', value: q.data?.pending_tasks ?? '—', sub: 'Across workflows', icon: ListTodo },
    {
      label: 'Assigned transactions',
      value: q.data?.assigned_transactions ?? '—',
      sub: 'Workspaces you can access',
      icon: Link2,
    },
  ];

  const recent = q.data?.recent_documents ?? [];

  return (
    <div className="p-8 space-y-8">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Operations dashboard</h2>
        <p className="text-sm text-ultrion-text-secondary mt-1">
          Your daily document workload, assignments, and recent activity.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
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

      <div className="enterprise-card p-6">
        <div className="flex items-center gap-2 mb-4">
          <FileText size={16} className="text-ultrion-text-muted" />
          <h3 className="text-sm font-bold text-ultrion-text-primary">Recent documents</h3>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-ultrion-text-muted">No recent uploads yet.</p>
        ) : (
          <ul className="divide-y divide-ultrion-border">
            {recent.map((d) => (
              <li key={d.id} className="py-3 flex justify-between gap-4 text-sm">
                <span className="font-medium text-ultrion-text-primary truncate">{d.original_name ?? 'Document'}</span>
                <span className="text-xs text-ultrion-text-muted shrink-0">
                  {d.uploaded_at ? formatSafe(d.uploaded_at) : '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function formatSafe(iso: string) {
  try {
    return format(new Date(iso), 'MMM d, yyyy HH:mm');
  } catch {
    return '—';
  }
}
