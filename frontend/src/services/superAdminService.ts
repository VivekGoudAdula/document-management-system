import { api } from '../lib/axios';

export type OrganizationCreatePayload = {
  company_name: string;
  company_domain: string;
  company_code?: string;
  admin_full_name: string;
  admin_email: string;
  admin_password: string;
};

export const superAdminService = {
  async stats() {
    const { data } = await api.get('/super-admin/stats');
    return data;
  },
  async listOrganizations(search?: string) {
    const { data } = await api.get('/super-admin/organizations', { params: { search } });
    return data.items as Array<Record<string, unknown>>;
  },
  async createOrganization(payload: OrganizationCreatePayload) {
    const { data } = await api.post('/super-admin/organizations', payload);
    return data;
  },
  async listCompanyAdmins(search?: string) {
    const { data } = await api.get('/super-admin/company-admins', { params: { search } });
    return data.items as Array<Record<string, unknown>>;
  },

  async updateOrganization(
    id: string,
    payload: { company_name?: string; company_domain?: string },
  ) {
    const { data } = await api.put(`/admin/companies/${id}`, {
      company_name: payload.company_name,
      company_domain: payload.company_domain,
    });
    return data;
  },

  async toggleOrganizationActive(id: string) {
    const { data } = await api.put(`/admin/companies/${id}/toggle-active`);
    return data;
  },
  async analyticsOverview() {
    const { data } = await api.get('/super-admin/analytics/overview');
    return data;
  },
};
