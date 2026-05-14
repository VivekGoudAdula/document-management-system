import { api } from '../lib/axios';
import type { AuthUser } from './authService';

export interface EmployeeDashboardResponse {
  success: boolean;
  my_uploads: number;
  pending_tasks: number;
  assigned_transactions: number;
  recent_documents: { id: string; original_name?: string; uploaded_at?: string }[];
}

export interface EmployeeTasksResponse {
  success: boolean;
  pending_approvals: unknown[];
  assigned_workflows: unknown[];
  rejected_documents: unknown[];
  review_requests: unknown[];
}

export const employeeService = {
  async getDashboard() {
    const { data } = await api.get<EmployeeDashboardResponse>('/employee/dashboard');
    return data;
  },

  async getTasks() {
    const { data } = await api.get<EmployeeTasksResponse>('/employee/tasks');
    return data;
  },

  async getProfile() {
    const { data } = await api.get<{ success: boolean; user: AuthUser }>('/employee/profile');
    return data;
  },

  async changePassword(current_password: string, new_password: string) {
    const { data } = await api.put<{ success: boolean; message?: string }>('/employee/password', {
      current_password,
      new_password,
    });
    return data;
  },
};
