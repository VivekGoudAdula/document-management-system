import { api } from '../lib/axios';

export interface AuditLogRow {
  id: string;
  event_type: string;
  entity_type: string;
  entity_id?: string | null;
  transaction_id?: string | null;
  performed_by: { user_id?: string | null; name?: string; role?: string };
  metadata: Record<string, unknown>;
  timestamp?: string;
  status: string;
}

export interface AuditDashboard {
  success: boolean;
  total_events: number;
  upload_actions: number;
  approval_actions: number;
  security_events: number;
  archived_documents: number;
  activity_by_day: { date: string; count: number }[];
  event_distribution: { name: string; count: number }[];
  user_activity: { user_id: string; name: string; count: number }[];
}

export interface AuditTimelineItem {
  source: string;
  event_type: string;
  label: string;
  timestamp: string | null;
  performed_by: Record<string, unknown>;
  metadata: Record<string, unknown>;
  status: string;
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
    user_id?: string;
    document_type?: string;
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

  async getTimeline(transactionId: string) {
    const { data } = await api.get<{
      success: boolean;
      transaction_id: string;
      public_transaction_id?: string;
      items: AuditTimelineItem[];
    }>(`/audit/timeline/${transactionId}`);
    return data;
  },

  async exportBlob(params: Record<string, string | undefined>, format: 'csv' | 'json' = 'csv') {
    const { data } = await api.get<Blob>('/audit/export', {
      params: { ...params, format },
      responseType: 'blob',
    });
    return data;
  },
};
