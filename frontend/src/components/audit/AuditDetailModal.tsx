import React from 'react';
import { format } from 'date-fns';
import { Globe, Monitor, Shield, X } from 'lucide-react';
import type { AuditLogRow } from '../../services/auditService';
import { auditEventDotClass } from '../../lib/auditEventUi';

interface AuditDetailModalProps {
  row: AuditLogRow | null;
  onClose: () => void;
}

export default function AuditDetailModal({ row, onClose }: AuditDetailModalProps) {
  if (!row) return null;
  const pb = row.performed_by || {};
  const meta = row.metadata || {};
  const ip = String(meta.ip_address || '—');
  const browser = String(meta.browser || meta.user_agent || '—');

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
      <div className="bg-white w-full max-w-xl max-h-[90vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-ultrion-border flex justify-between items-start gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className={`mt-1 w-3 h-3 rounded-full shrink-0 ${auditEventDotClass(row.event_type)}`} />
            <div className="min-w-0">
              <h3 className="text-lg font-semibold text-ultrion-text-primary">Audit event detail</h3>
              <p className="text-xs text-ultrion-text-muted mt-0.5">
                {row.timestamp ? format(new Date(row.timestamp), 'PPpp') : '—'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-ultrion-bg text-ultrion-text-muted shrink-0">
            <X size={20} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4 text-sm">
          <section className="rounded-xl border border-ultrion-border bg-ultrion-bg/40 p-4 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted">Action</p>
            <p className="font-semibold text-ultrion-text-primary">{row.message || row.event_type.replace(/_/g, ' ')}</p>
            <p className="text-xs text-ultrion-text-secondary">
              {row.event_category} · {row.status}
            </p>
          </section>
          <section className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted mb-1">Performed by</p>
              <p className="font-medium">{pb.name || '—'}</p>
              <p className="text-xs text-ultrion-text-muted">{pb.email || pb.role}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted mb-1">Target</p>
              <p className="font-medium truncate">{row.target_entity?.entity_name || row.entity_type || '—'}</p>
              <p className="text-xs font-mono text-ultrion-text-muted truncate">{row.document_id || row.entity_id || '—'}</p>
            </div>
          </section>
          <section className="flex flex-wrap gap-3">
            <div className="flex items-center gap-2 text-xs text-ultrion-text-secondary rounded-lg border border-ultrion-border px-3 py-2">
              <Globe size={14} />
              IP: {ip}
            </div>
            <div className="flex items-center gap-2 text-xs text-ultrion-text-secondary rounded-lg border border-ultrion-border px-3 py-2">
              <Monitor size={14} />
              <span className="truncate max-w-[200px]">{browser}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-ultrion-text-secondary rounded-lg border border-ultrion-border px-3 py-2">
              <Shield size={14} />
              Immutable log
            </div>
          </section>
          <section>
            <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted mb-2">Metadata</p>
            <pre className="text-xs bg-ultrion-bg rounded-xl p-3 border border-ultrion-border overflow-x-auto max-h-48">
              {JSON.stringify(meta, null, 2)}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
}
