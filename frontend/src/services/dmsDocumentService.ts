import { api } from '../lib/axios';
import type { WorkflowHistoryResponse } from './workflowService';

export interface RepositoryDocumentRow {
  id: string;
  company_id: string | null;
  department_id: string | null;
  category_id: string | null;
  document_type_id: string | null;
  folder_id?: string | null;
  visibility?: string;
  allowed_users?: string[];
  allowed_roles?: string[];
  allowed_departments?: string[];
  inherit_permissions?: boolean;
  department_name?: string | null;
  category_name?: string | null;
  document_type_name?: string | null;
  document_type_code?: string | null;
  uploader_name?: string | null;
  title: string;
  description: string;
  metadata_values: Record<string, unknown>;
  file_name: string;
  original_name: string;
  mime_type: string;
  file_size: number;
  uploaded_by: string | null;
  tags?: string[];
  is_deleted?: boolean;
  version?: number;
  current_version?: number;
  latest_version_id?: string;
  workflow_status?: string;
  uploaded_at?: string;
}

export const dmsDocumentService = {
  async list(params: {
    page?: number;
    page_size?: number;
    search?: string;
    company_id?: string;
    department_id?: string;
    category_id?: string;
    document_type_id?: string;
    workflow_status?: string;
    uploaded_by?: string;
    start_date?: string;
    end_date?: string;
  }) {
    const { data } = await api.get<{
      success: boolean;
      items: RepositoryDocumentRow[];
      total: number;
      page: number;
      page_size: number;
    }>('/dms/documents', { params });
    return data;
  },
  async get(id: string) {
    const { data } = await api.get<{ success: boolean; document: RepositoryDocumentRow }>(`/dms/documents/${id}`);
    return data.document;
  },
  async getWorkflow(id: string) {
    const { data } = await api.get<WorkflowHistoryResponse>(`/dms/documents/${id}/workflow`);
    return data;
  },
  async upload(form: FormData) {
    const { data } = await api.post<{ success: boolean; document: RepositoryDocumentRow }>('/dms/documents/upload', form);
    return data.document;
  },
  fetchPreviewBlob(id: string) {
    return api
      .get<Blob>(`/dms/documents/${id}/preview`, { responseType: 'blob', timeout: 120_000 })
      .then((r) => r.data);
  },
  download(id: string, filename: string) {
    return api.get<Blob>(`/dms/documents/${id}/download`, { responseType: 'blob', timeout: 120_000 }).then((res) => {
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'document';
      a.click();
      window.URL.revokeObjectURL(url);
    });
  },
  async delete(id: string) {
    await api.delete(`/dms/documents/${id}`);
  },
  async edit(id: string, form: FormData) {
    const { data } = await api.put<{ success: boolean; document: RepositoryDocumentRow }>(`/dms/documents/${id}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120_000,
    });
    return data.document;
  },
  async share(
    id: string,
    payload: {
      share_type: 'user' | 'department';
      permission: 'view' | 'edit';
      shared_user_id?: string | null;
      shared_department_id?: string | null;
      expires_at?: string | null;
    },
  ) {
    const { data } = await api.post<{ success: boolean; message: string }>(`/dms/documents/${id}/share`, payload);
    return data;
  },
  async move(id: string, folderId: string) {
    const { data } = await api.post<{ success: boolean; document: RepositoryDocumentRow }>(
      `/dms/documents/${id}/move`,
      { folder_id: folderId },
    );
    return data.document;
  },
};
