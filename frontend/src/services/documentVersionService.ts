import { api } from '../lib/axios';

export interface DocumentVersionRow {
  id: string;
  document_id: string;
  version_number: number;
  file_name: string;
  original_file_name: string;
  file_size: number;
  mime_type: string;
  uploaded_by: { user_id?: string; name?: string; role?: string };
  change_summary: string;
  metadata_values: Record<string, unknown>;
  workflow_status: string;
  is_restored_version: boolean;
  restored_from_version: number | null;
  is_current: boolean;
  created_at?: string;
}

export const documentVersionService = {
  async list(documentId: string) {
    const { data } = await api.get<{ success: boolean; items: DocumentVersionRow[] }>(
      `/dms/documents/${documentId}/versions`,
    );
    return data.items;
  },

  async upload(documentId: string, file: File, changeSummary: string) {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('change_summary', changeSummary);
    const { data } = await api.post<{ success: boolean; version: DocumentVersionRow }>(
      `/dms/documents/${documentId}/versions`,
      fd,
      { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120_000 },
    );
    return data.version;
  },

  async restore(documentId: string, versionId: string, changeSummary?: string) {
    const fd = new FormData();
    fd.append('change_summary', changeSummary || 'Restored from previous version');
    const { data } = await api.post<{ success: boolean; version: DocumentVersionRow }>(
      `/dms/documents/${documentId}/versions/${versionId}/restore`,
      fd,
    );
    return data.version;
  },

  fetchPreviewBlob(documentId: string, versionId: string) {
    return api
      .get<Blob>(`/dms/documents/${documentId}/versions/${versionId}/preview`, {
        responseType: 'blob',
        timeout: 120_000,
      })
      .then((r) => r.data);
  },

  download(documentId: string, versionId: string, filename: string) {
    return api
      .get<Blob>(`/dms/documents/${documentId}/versions/${versionId}/download`, {
        responseType: 'blob',
        timeout: 120_000,
      })
      .then((res) => {
        const url = window.URL.createObjectURL(res.data);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || 'document';
        a.click();
        window.URL.revokeObjectURL(url);
      });
  },
};
