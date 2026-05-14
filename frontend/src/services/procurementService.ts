import { api } from '../lib/axios';
import type { WorkflowHistoryResponse } from './workflowService';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api';

export type ProcurementStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'completed';
export type ProcurementDocType = 'PO' | 'GRN' | 'WB' | 'INV';

export interface ProcurementTransactionRow {
  id: string;
  transaction_id: string;
  vendor_name: string;
  po_number: string;
  invoice_number: string;
  grn_number: string;
  wb_number: string;
  workflow_enabled?: boolean;
  status: string;
  company_id?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  document_count: number;
  latest_activity?: string | null;
  workflow_instance_id?: string | null;
  workflow_status?: string | null;
  workflow_stage?: string | null;
}

export interface ProcurementDocumentMeta {
  id: string;
  transaction_ref: string;
  document_type: string;
  file_name: string;
  original_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  uploaded_by?: string | null;
  uploaded_at?: string | null;
  version: number;
  status: string;
  ai_processed: boolean;
}

export interface ProcurementListParams {
  page?: number;
  page_size?: number;
  search?: string;
  vendor?: string;
  status?: string;
  document_type?: string;
  start_date?: string;
  end_date?: string;
}

export interface CreateProcurementPayload {
  vendor_name: string;
  po_number: string;
  invoice_number: string;
  grn_number: string;
  wb_number: string;
  /** When true (default), auto-start the active approval workflow on create / document upload. */
  use_workflow?: boolean;
}

export const procurementService = {
  async listVendors() {
    const { data } = await api.get<{ success: boolean; items: string[] }>('/procurement/vendors');
    return data;
  },

  async list(params: ProcurementListParams) {
    const { data } = await api.get<{
      success: boolean;
      items: ProcurementTransactionRow[];
      total: number;
      page: number;
      page_size: number;
    }>('/procurement', { params });
    return data;
  },

  async create(payload: CreateProcurementPayload) {
    const { data } = await api.post<{ success: boolean; transaction: ProcurementTransactionRow }>(
      '/procurement',
      payload,
    );
    return data;
  },

  async getById(id: string) {
    const { data } = await api.get<{
      success: boolean;
      transaction: ProcurementTransactionRow;
      documents: ProcurementDocumentMeta[];
      documents_by_type: Record<string, ProcurementDocumentMeta[]>;
      workflow?: WorkflowHistoryResponse | null;
    }>(`/procurement/${id}`);
    return data;
  },

  async updateStatus(id: string, status: ProcurementStatus) {
    const { data } = await api.patch<{ success: boolean; transaction: ProcurementTransactionRow }>(
      `/procurement/${id}`,
      { status },
    );
    return data;
  },

  async upload(transactionId: string, documentType: ProcurementDocType, file: File) {
    const form = new FormData();
    form.append('transaction_id', transactionId);
    form.append('document_type', documentType);
    form.append('file', file);
    const { data } = await api.post<{ success: boolean; document: ProcurementDocumentMeta }>(
      '/procurement/upload',
      form,
    );
    return data;
  },

  async deleteDocument(documentId: string) {
    const { data } = await api.delete<{ success: boolean; message: string }>(
      `/procurement/documents/${documentId}`,
    );
    return data;
  },

  previewUrl(documentId: string) {
    return `${API_BASE}/procurement/documents/${documentId}/preview`;
  },

  async fetchPreviewBlob(documentId: string) {
    const res = await api.get(`/procurement/documents/${documentId}/preview`, { responseType: 'blob' });
    return res.data as Blob;
  },

  async download(documentId: string, filename: string) {
    const res = await api.get(`/procurement/documents/${documentId}/download`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },
};
