import { api } from '../lib/axios';

export interface TransactionRow {
  id: string;
  txn_id: string;
  po_number: string;
  wb_number: string;
  grn_number: string;
  invoice_number: string;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  document_count: number;
  latest_activity?: string | null;
}

export interface TransactionListParams {
  page?: number;
  page_size?: number;
  search?: string;
  start_date?: string;
  end_date?: string;
  file_type?: string;
}

export interface CreateTransactionPayload {
  po_number: string;
  wb_number: string;
  grn_number: string;
  invoice_number: string;
}

export interface DocumentMeta {
  id: string;
  transaction_id: string;
  file_name: string;
  original_name: string;
  file_type: string;
  mime_type: string;
  file_size: number;
  file_path: string;
  uploaded_by?: string | null;
  uploaded_at?: string | null;
  tags: string[];
  ai_summary: string;
  status: string;
}

export const transactionService = {
  async list(params: TransactionListParams) {
    const { data } = await api.get<{
      success: boolean;
      items: TransactionRow[];
      total: number;
      page: number;
      page_size: number;
    }>('/transactions', { params });
    return data;
  },

  async get(id: string) {
    const { data } = await api.get<{
      success: boolean;
      transaction: TransactionRow;
      documents: DocumentMeta[];
    }>(`/transactions/${id}`);
    return data;
  },

  async create(payload: CreateTransactionPayload) {
    const { data } = await api.post<{ success: boolean; transaction: TransactionRow }>(
      '/transactions',
      payload,
    );
    return data;
  },
};
