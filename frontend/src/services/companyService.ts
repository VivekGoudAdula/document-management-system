import { api } from '../lib/axios';

export interface CompanyRow {
  id: string;
  company_name: string;
  company_code: string;
  industry: string;
  is_active: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  employee_count?: number;
}

export interface CreateCompanyPayload {
  company_name: string;
  company_code: string;
  industry: string;
}

export interface UpdateCompanyPayload {
  company_name?: string;
  industry?: string;
}

export const companyService = {
  async list(search?: string) {
    const { data } = await api.get<{ success: boolean; items: CompanyRow[] }>('/admin/companies', {
      params: { search },
    });
    return data;
  },

  async create(payload: CreateCompanyPayload) {
    const { data } = await api.post<{ success: boolean; company: CompanyRow }>('/admin/companies', payload);
    return data;
  },

  async update(id: string, payload: UpdateCompanyPayload) {
    const { data } = await api.put<{ success: boolean; company: CompanyRow }>(`/admin/companies/${id}`, payload);
    return data;
  },

  async toggleActive(id: string) {
    const { data } = await api.put<{ success: boolean; company: CompanyRow }>(
      `/admin/companies/${id}/toggle-active`,
    );
    return data;
  },
};
