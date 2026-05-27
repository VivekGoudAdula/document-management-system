import { api } from '../lib/axios';

export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  role: string;
  company_id?: string | null;
  department_id?: string | null;
  department?: string;
  designation?: string;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
  last_login_at?: string | null;
  permissions?: string[];
  access_scope?: 'department' | 'custom' | 'company';
  allowed_department_ids?: string[];
  can_view_all_company_documents?: boolean;
  can_manage_all_company_documents?: boolean;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  success: boolean;
  token: string;
  user: AuthUser;
}

export interface MeResponse {
  success: boolean;
  user: AuthUser;
}

export const authService = {
  async login(payload: LoginPayload): Promise<LoginResponse> {
    const { data } = await api.post<LoginResponse>('/auth/login', payload);
    return data;
  },

  async me(): Promise<MeResponse> {
    const { data } = await api.get<MeResponse>('/auth/me');
    return data;
  },
};
