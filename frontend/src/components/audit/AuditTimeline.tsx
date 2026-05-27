import React from 'react';
import { Loader2 } from 'lucide-react';
import AuditEventCard from './AuditEventCard';
import type { AuditTimelineItem } from '../../services/auditService';

interface AuditTimelineProps {
  items: AuditTimelineItem[];
  loading?: boolean;
  emptyMessage?: string;
}

export default function AuditTimeline({
  items,
  loading = false,
  emptyMessage = 'No activity recorded yet.',
}: AuditTimelineProps) {
  if (loading) {
    return (
      <p className="text-sm text-ultrion-text-muted flex items-center gap-2 py-8">
        <Loader2 className="animate-spin" size={18} />
        Loading activity…
      </p>
    );
  }
  if (!items.length) {
    return <p className="text-sm text-ultrion-text-muted py-6">{emptyMessage}</p>;
  }
  return (
    <div className="space-y-0">
      {items.map((item, idx) => (
        <div key={`${item.timestamp ?? 't'}-${idx}`}>
          <AuditEventCard item={item} showConnector={idx < items.length - 1} />
        </div>
      ))}
    </div>
  );
}
