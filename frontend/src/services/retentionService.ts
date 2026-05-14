import { api } from '../lib/axios';

export interface RetentionPolicy {
  id: string;
  policy_name: string;
  document_types: string[];
  retention_days: number;
  auto_archive: boolean;
  auto_delete: boolean;
  legal_hold_enabled: boolean;
  is_active: boolean;
  created_by: string;
  created_at?: string;
  updated_at?: string;
}

export interface ArchivedDocumentRow {
  id: string;
  original_document_id: string;
  transaction_id: string;
  public_transaction_id?: string | null;
  file_name: string;
  original_name: string;
  archived_at?: string;
  archived_by_policy?: string | null;
  restore_available: boolean;
  archive_reason: string;
}

export const retentionService = {
  async dashboard() {
    const { data } = await api.get('/retention/dashboard');
    return data as {
      success: boolean;
      active_policies: number;
      archived_documents: number;
      legal_hold_documents: number;
      expiring_soon: number;
    };
  },

  async listPolicies() {
    const { data } = await api.get<{ success: boolean; items: RetentionPolicy[] }>('/retention/policies');
    return data;
  },

  async createPolicy(body: {
    policy_name: string;
    document_types: string[];
    retention_days: number;
    auto_archive: boolean;
    auto_delete?: boolean;
    legal_hold_enabled: boolean;
  }) {
    const { data } = await api.post<{ success: boolean; policy: RetentionPolicy }>('/retention/policies', body);
    return data;
  },

  async updatePolicy(id: string, body: { is_active?: boolean; policy_name?: string; retention_days?: number }) {
    const { data } = await api.put<{ success: boolean; policy: RetentionPolicy }>(`/retention/policies/${id}`, body);
    return data;
  },

  async applyPolicy(id: string) {
    const { data } = await api.post(`/retention/apply/${id}`);
    return data as { success: boolean; archived_count?: number; errors?: string[] };
  },

  async processAll() {
    const { data } = await api.post('/retention/process');
    return data as { success: boolean; archived_count?: number; errors?: string[] };
  },

  async listArchived(params?: { page?: number; page_size?: number; search?: string; restore_available?: boolean }) {
    const { data } = await api.get<{
      success: boolean;
      items: ArchivedDocumentRow[];
      total: number;
      page: number;
      page_size: number;
    }>('/retention/archived', { params });
    return data;
  },

  async restore(id: string) {
    const { data } = await api.post(`/retention/restore/${id}`);
    return data as { success: boolean; document_id?: string };
  },

  async legalHold(documentId: string, enabled: boolean) {
    const { data } = await api.post(`/retention/legal-hold/${documentId}`, { enabled });
    return data;
  },
};
