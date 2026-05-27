import { api } from '../lib/axios';

export interface AdminStats {
  total_companies: number;
  total_employees: number;
  active_workflows: number;
  total_documents: number;
  total_repository_documents?: number;
  total_procurement_transactions?: number;
}

export interface AdminUserRow {
  id: string;
  full_name: string;
  email: string;
  role: string;
  company_id?: string | null;
  department?: string;
  department_id?: string | null;
  designation?: string;
  is_active?: boolean;
  created_at?: string;
  access_scope?: 'department' | 'custom' | 'company';
  allowed_department_ids?: string[];
  can_view_all_company_documents?: boolean;
  can_manage_all_company_documents?: boolean;
}

export interface AnalyticsOverview {
  success: boolean;
  total_employees: number;
  total_documents: number;
  total_repository_documents?: number;
  procurement_transactions: number;
  procurement_documents: number;
  ai_processed_documents: number;
  procurement_status_distribution: Record<string, number>;
  uploads_by_day: { date: string; count: number }[];
  enterprise_uploads_by_day?: { date: string; count: number }[];
  documents_by_department?: { department: string; count: number }[];
  document_workflow_status_distribution?: Record<string, number>;
  workflow_activity: { action: string; count: number }[];
  active_workflows?: number;
  approvals_today?: number;
  rejection_rate_percent?: number;
  workflow_completion_rate_percent?: number;
  audit_activity_count?: number;
  archive_count?: number;
  retention_compliance_rate?: number;
  legal_hold_count?: number;
}

export const adminService = {
  async getStats() {
    const { data } = await api.get<{ success: boolean } & AdminStats>('/admin/stats');
    return data;
  },

  async getAnalyticsOverview() {
    const { data } = await api.get<AnalyticsOverview>('/admin/analytics/overview');
    return data;
  },

  async listUsers(params?: { search?: string; role?: string; company_id?: string }) {
    const { data } = await api.get<{ success: boolean; items: AdminUserRow[] }>('/admin/users', { params });
    return data;
  },

  async createUser(body: {
    full_name: string;
    email: string;
    password: string;
    role: string;
    department?: string;
    department_id?: string;
    designation?: string;
    company_id?: string | null;
    access_scope?: string;
    allowed_department_ids?: string[];
    can_view_all_company_documents?: boolean;
    can_manage_all_company_documents?: boolean;
  }) {
    const { data } = await api.post<{ success: boolean; user: AdminUserRow }>('/admin/users', body);
    return data;
  },

  async updateUser(
    id: string,
    body: {
      full_name?: string;
      department?: string;
      department_id?: string;
      designation?: string;
      role?: string;
      company_id?: string | null;
      access_scope?: string;
      allowed_department_ids?: string[];
      can_view_all_company_documents?: boolean;
      can_manage_all_company_documents?: boolean;
    },
  ) {
    const { data } = await api.put<{ success: boolean; user: AdminUserRow }>(`/admin/users/${id}`, body);
    return data;
  },

  async toggleUserStatus(id: string) {
    const { data } = await api.put<{ success: boolean; user: AdminUserRow }>(`/admin/users/${id}/toggle-status`);
    return data;
  },

  async resetPassword(id: string, new_password: string) {
    const { data } = await api.put<{ success: boolean; message?: string }>(`/admin/users/${id}/reset-password`, {
      new_password,
    });
    return data;
  },

  async deleteUser(id: string) {
    const { data } = await api.delete<{ success: boolean; message?: string }>(`/admin/users/${id}`);
    return data;
  },
};
