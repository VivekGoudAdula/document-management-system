import { api } from '../lib/axios';

export interface AuditLogRow {
  id: string;
  company_id?: string | null;
  department_id?: string | null;
  document_id?: string | null;
  document_type_id?: string | null;
  event_type: string;
  event_type_normalized?: string;
  event_category?: string;
  entity_type: string;
  entity_id?: string | null;
  transaction_id?: string | null;
  performed_by: { user_id?: string | null; name?: string; email?: string; role?: string };
  target_entity?: { entity_type?: string; entity_id?: string; entity_name?: string };
  metadata: Record<string, unknown>;
  message?: string;
  timestamp?: string;
  created_at?: string;
  status: string;
}

export interface AuditDashboard {
  success: boolean;
  total_events: number;
  upload_actions: number;
  download_actions?: number;
  approval_actions: number;
  security_events: number;
  failed_access_attempts?: number;
  archived_documents: number;
  share_actions?: number;
  edit_actions?: number;
  delete_actions?: number;
  version_upload_actions?: number;
  version_restore_actions?: number;
  activity_by_day: { date: string; count: number }[];
  uploads_by_day?: { date: string; count: number }[];
  downloads_by_day?: { date: string; count: number }[];
  most_accessed_docs?: { document_id: string; name: string; count: number }[];
  workflow_activity?: { event_type: string; count: number }[];
  event_distribution: { name: string; count: number }[];
  user_activity: { user_id: string; name: string; count: number }[];
}

export interface AuditTimelineItem {
  source: string;
  event_type: string;
  event_category?: string;
  label: string;
  message?: string;
  timestamp: string | null;
  performed_by: Record<string, unknown>;
  metadata: Record<string, unknown>;
  status: string;
  document_id?: string | null;
}

export interface DocumentTimelineResponse {
  success: boolean;
  document_id: string;
  document_title?: string;
  items: AuditTimelineItem[];
}

export const auditService = {
  async getDashboard(): Promise<AuditDashboard> {
    const { data } = await api.get<AuditDashboard>('/audit/dashboard');
    return data;
  },

  async getLogs(params: {
    page?: number;
    page_size?: number;
    event_type?: string;
    event_category?: string;
    user_id?: string;
    department_id?: string;
    document_type?: string;
    document_id?: string;
    transaction_id?: string;
    status?: string;
    date_from?: string;
    date_to?: string;
    sort?: string;
  }) {
    const { data } = await api.get<{
      success: boolean;
      items: AuditLogRow[];
      total: number;
      page: number;
      page_size: number;
    }>('/audit/logs', { params });
    return data;
  },

  async getLog(logId: string) {
    const { data } = await api.get<{ success: boolean; item: AuditLogRow }>(`/audit/logs/${logId}`);
    return data.item;
  },

  async getDocumentTimeline(documentId: string): Promise<DocumentTimelineResponse> {
    const { data } = await api.get<DocumentTimelineResponse>(`/audit/document/${documentId}`);
    return data;
  },

  async getTimeline(transactionId: string) {
    const { data } = await api.get<{
      success: boolean;
      transaction_id: string;
      public_transaction_id?: string;
      document_id?: string;
      document_title?: string;
      items: AuditTimelineItem[];
    }>(`/audit/timeline/${transactionId}`);
    return data;
  },

  async exportBlob(params: Record<string, string | undefined>, format: 'csv' | 'json' | 'pdf' = 'csv') {
    const { data } = await api.get<Blob>('/audit/export', {
      params: { ...params, format },
      responseType: 'blob',
    });
    return data;
  },
};
