import { api } from '../lib/axios';
import type { DocumentMeta } from './transactionService';

export interface DocumentListParams {
  page?: number;
  page_size?: number;
  search?: string;
  file_type?: string;
  transaction_id?: string;
}

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api';

export const documentService = {
  async list(params: DocumentListParams) {
    const { data } = await api.get<{
      success: boolean;
      items: DocumentMeta[];
      total: number;
      page: number;
      page_size: number;
    }>('/documents', { params });
    return data;
  },

  async upload(transactionId: string, file: File) {
    const form = new FormData();
    form.append('transaction_id', transactionId);
    form.append('file', file);
    const { data } = await api.post<{ success: boolean; document: DocumentMeta }>(
      '/documents/upload',
      form,
    );
    return data;
  },

  async delete(id: string) {
    const { data } = await api.delete<{ success: boolean; message: string }>(`/documents/${id}`);
    return data;
  },

  previewUrl(documentId: string) {
    return `${API_BASE}/documents/${documentId}/preview`;
  },

  async fetchPreviewBlob(documentId: string) {
    const res = await api.get(`/documents/${documentId}/preview`, { responseType: 'blob' });
    return res.data as Blob;
  },

  async download(documentId: string, filename: string) {
    const res = await api.get(`/documents/${documentId}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },
};
