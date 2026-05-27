/** Enterprise audit event colors and labels (subtle governance palette). */

const EVENT_COLORS: Record<string, string> = {
  document_uploaded: 'bg-emerald-500',
  document_version_uploaded: 'bg-emerald-600',
  document_version_restored: 'bg-teal-600',
  document_version_previewed: 'bg-blue-500',
  document_version_downloaded: 'bg-blue-600',
  document_workflow_approved: 'bg-emerald-500',
  document_workflow_completed: 'bg-emerald-600',
  document_workflow_started: 'bg-violet-500',
  document_workflow_rejected: 'bg-red-500',
  document_deleted: 'bg-red-500',
  document_previewed: 'bg-blue-500',
  document_downloaded: 'bg-blue-600',
  document_metadata_updated: 'bg-amber-500',
  document_shared: 'bg-indigo-500',
  document_permission_changed: 'bg-indigo-600',
  document_restored: 'bg-teal-500',
  document_retention_applied: 'bg-slate-500',
  user_login: 'bg-slate-500',
  user_logout: 'bg-slate-400',
  security_access_denied: 'bg-red-600',
  user_created: 'bg-slate-600',
  user_updated: 'bg-slate-500',
};

const LEGACY: Record<string, string> = {
  document_upload: 'document_uploaded',
  document_delete: 'document_deleted',
  document_preview: 'document_previewed',
  workflow_started: 'document_workflow_started',
  workflow_approved: 'document_workflow_approved',
  workflow_completed: 'document_workflow_completed',
  workflow_rejected: 'document_workflow_rejected',
};

export function normalizeAuditEventType(eventType: string): string {
  return LEGACY[eventType] || eventType;
}

export function auditEventDotClass(eventType: string): string {
  const key = normalizeAuditEventType(eventType);
  return EVENT_COLORS[key] || 'bg-ultrion-accent';
}

export function auditEventLabel(eventType: string, metadata?: Record<string, unknown>): string {
  const key = normalizeAuditEventType(eventType);
  const vn = metadata?.version_number;
  const restoredFrom = metadata?.restored_from_version;
  const newVersion = metadata?.new_version;
  if (key === 'document_version_uploaded' && vn != null) {
    return `uploaded version v${vn}`;
  }
  if (key === 'document_version_restored' && restoredFrom != null && newVersion != null) {
    return `restored v${restoredFrom} as v${newVersion}`;
  }
  if (key === 'document_version_previewed' && vn != null) {
    return `previewed version v${vn}`;
  }
  if (key === 'document_version_downloaded' && vn != null) {
    return `downloaded version v${vn}`;
  }
  const stage = metadata?.workflow_stage || metadata?.stage;
  if (key === 'document_workflow_approved' && stage) {
    return `Approved stage "${String(stage)}"`;
  }
  if (key === 'document_workflow_rejected' && stage) {
    return `Rejected at "${String(stage)}"`;
  }
  const labels: Record<string, string> = {
    document_uploaded: 'uploaded document',
    document_previewed: 'viewed document',
    document_downloaded: 'downloaded document',
    document_metadata_updated: 'updated metadata',
    document_deleted: 'deleted document',
    document_restored: 'restored document',
    document_shared: 'shared document',
    document_permission_changed: 'changed permissions',
    document_workflow_started: 'started workflow',
    document_workflow_approved: 'approved workflow stage',
    document_workflow_rejected: 'rejected workflow',
    document_workflow_completed: 'completed workflow',
    document_version_uploaded: 'uploaded new version',
    document_version_restored: 'restored a previous version',
    document_version_previewed: 'previewed a historical version',
    document_version_downloaded: 'downloaded a historical version',
    document_retention_applied: 'applied retention policy',
    user_login: 'logged in',
    user_logout: 'logged out',
    security_access_denied: 'access denied',
    user_created: 'created user',
    user_updated: 'updated user',
  };
  return labels[key] || key.replace(/_/g, ' ');
}

export function formatTimelineSentence(
  performerName: string,
  eventType: string,
  metadata?: Record<string, unknown>,
): string {
  const who = performerName?.trim() || 'System';
  return `${who} ${auditEventLabel(eventType, metadata)}`;
}

export const EVENT_CATEGORIES = [
  { value: '', label: 'All categories' },
  { value: 'document', label: 'Document actions' },
  { value: 'workflow', label: 'Workflow actions' },
  { value: 'security', label: 'Security actions' },
  { value: 'user_management', label: 'User management' },
  { value: 'system', label: 'System' },
  { value: 'retention', label: 'Retention' },
] as const;
