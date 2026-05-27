import { api } from '../lib/axios';
import type { AuthUser } from './authService';

export interface CreateUserPayload {
  full_name: string;
  email: string;
  password: string;
  role: string;
  company_id?: string | null;
  department?: string;
  department_id?: string;
  designation?: string;
}

export interface UpdateUserPayload {
  full_name?: string;
  role?: string;
  company_id?: string | null;
  department?: string;
  department_id?: string;
  designation?: string;
}

export const userService = {
  async list(params?: { search?: string; company_id?: string; role?: string }) {
    const { data } = await api.get<{ success: boolean; items: AuthUser[] }>('/admin/users', { params });
    return data;
  },

  async create(payload: CreateUserPayload) {
    const { data } = await api.post<{ success: boolean; user: AuthUser }>('/admin/users', payload);
    return data;
  },

  async update(id: string, payload: UpdateUserPayload) {
    const { data } = await api.put<{ success: boolean; user: AuthUser }>(`/admin/users/${id}`, payload);
    return data;
  },

  async resetPassword(id: string, new_password: string) {
    const { data } = await api.put<{ success: boolean; message: string }>(`/admin/users/${id}/reset-password`, {
      new_password,
    });
    return data;
  },

  async toggleStatus(id: string) {
    const { data } = await api.put<{ success: boolean; user: AuthUser }>(`/admin/users/${id}/toggle-status`);
    return data;
  },

  async remove(id: string) {
    const { data } = await api.delete<{ success: boolean; message: string }>(`/admin/users/${id}`);
    return data;
  },
};
