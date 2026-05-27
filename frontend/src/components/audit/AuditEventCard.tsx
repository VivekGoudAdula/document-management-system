import React from 'react';
import { format } from 'date-fns';
import { auditEventDotClass, formatTimelineSentence } from '../../lib/auditEventUi';
import type { AuditTimelineItem } from '../../services/auditService';

interface AuditEventCardProps {
  item: AuditTimelineItem;
  showConnector?: boolean;
}

export default function AuditEventCard({ item, showConnector = true }: AuditEventCardProps) {
  const pb = item.performed_by || {};
  const name = String(pb.name || pb.email || 'System');
  // Always show the performer name for governance readability.
  const sentence = formatTimelineSentence(name, item.event_type, item.metadata);
  const detail = item.message && item.message !== sentence ? String(item.message) : '';
  const ts = item.timestamp ? format(new Date(item.timestamp), 'MMM d, yyyy — h:mm a') : '—';

  return (
    <div className={`relative pl-6 ${showConnector ? 'pb-6 border-l border-ultrion-border' : ''}`}>
      <span
        className={`absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full border-2 border-white shadow ${auditEventDotClass(item.event_type)}`}
      />
      <p className="text-xs text-ultrion-text-muted tabular-nums">{ts}</p>
      <p className="text-sm font-semibold text-ultrion-text-primary mt-0.5">{sentence}</p>
      {detail ? <p className="text-xs text-ultrion-text-secondary mt-1">{detail}</p> : null}
      {item.metadata?.comment ? (
        <p className="text-xs text-ultrion-text-secondary mt-1 italic">&ldquo;{String(item.metadata.comment)}&rdquo;</p>
      ) : null}
      {item.metadata?.change_summary ? (
        <p className="text-xs text-ultrion-text-secondary mt-1">
          <span className="font-bold text-ultrion-text-muted uppercase tracking-wider text-[10px]">Summary · </span>
          {String(item.metadata.change_summary)}
        </p>
      ) : null}
      {item.status === 'failed' ? (
        <span className="inline-block mt-1 text-[10px] font-bold uppercase text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded">
          Failed
        </span>
      ) : null}
    </div>
  );
}
