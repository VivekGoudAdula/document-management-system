import { api } from '../lib/axios';

export interface WorkflowStage {
  stage_order: number;
  stage_name: string;
  assigned_role: string;
  assigned_user_id?: string | null;
  assignee_name?: string;
}

export interface ApproverDirectoryUser {
  id: string;
  full_name: string;
  email: string;
  role: string;
  company_id?: string | null;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  is_active: boolean;
  stages: WorkflowStage[];
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface WorkflowTask {
  id: string;
  workflow_instance_id: string;
  transaction_id: string;
  assigned_to: string;
  stage_order: number;
  stage_name: string;
  status: string;
  priority?: string;
  comments: { user_id: string; text: string; created_at?: string }[];
  action_taken?: string | null;
  created_at?: string | null;
  completed_at?: string | null;
  assignee_name?: string;
  assignee_email?: string;
  transaction_label?: string;
  vendor_name?: string;
}

export interface WorkflowInstance {
  id: string;
  workflow_template_id: string;
  transaction_id: string;
  current_stage: number;
  status: string;
  started_by?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  updated_at?: string | null;
  events?: {
    at?: string;
    user_id?: string;
    action: string;
    stage?: number;
    stage_name?: string | null;
    comment?: string | null;
  }[];
}

export interface WorkflowHistoryResponse {
  success: boolean;
  instance: WorkflowInstance | null;
  tasks: WorkflowTask[];
  events: NonNullable<WorkflowInstance['events']>;
  template: WorkflowTemplate | null;
}

export interface AdminWorkflowRow {
  instance: WorkflowInstance;
  transaction_id_label: string;
  vendor_name: string;
  current_stage_name: string;
  assigned_user_id: string;
  assigned_user_name: string;
  started_by_name: string;
  procurement_status: string;
  last_activity?: string | null;
}

export const workflowService = {
  async createTemplate(body: {
    name: string;
    description?: string;
    activate_for_procurement?: boolean;
    stages: { stage_name: string; assigned_role: 'employee' | 'admin'; assigned_user_id?: string }[];
  }) {
    const { data } = await api.post<{ success: boolean; template: WorkflowTemplate }>('/workflows/templates', body);
    return data;
  },

  async activateTemplate(templateId: string) {
    const { data } = await api.post<{ success: boolean; template: WorkflowTemplate }>(
      `/workflows/templates/${templateId}/activate`,
    );
    return data;
  },

  async getApproverDirectory(companyId?: string) {
    const { data } = await api.get<{
      success: boolean;
      employees: ApproverDirectoryUser[];
      administrators: ApproverDirectoryUser[];
    }>('/workflows/approver-directory', { params: { company_id: companyId || undefined } });
    return data;
  },

  async getTemplates(activeOnly = false) {
    const { data } = await api.get<{ success: boolean; items: WorkflowTemplate[] }>('/workflows/templates', {
      params: { active_only: activeOnly },
    });
    return data;
  },

  async startWorkflow(transactionId: string) {
    const { data } = await api.post<{ success: boolean; instance: WorkflowInstance }>(`/workflows/start/${transactionId}`);
    return data;
  },

  async getMyTasks(params?: { status?: string; from_date?: string; search?: string }) {
    const { data } = await api.get<{ success: boolean; items: WorkflowTask[] }>('/workflows/my-tasks', { params });
    return data;
  },

  async approveTask(taskId: string, comment?: string) {
    const { data } = await api.post<{ success: boolean; workflow_completed?: boolean; procurement_status?: string; next_task_id?: string }>(
      `/workflows/tasks/${taskId}/approve`,
      { comment: comment ?? '' },
    );
    return data;
  },

  async rejectTask(taskId: string, comment: string) {
    const { data } = await api.post<{ success: boolean; workflow_status?: string; procurement_status?: string }>(
      `/workflows/tasks/${taskId}/reject`,
      { comment },
    );
    return data;
  },

  async addTaskComment(taskId: string, comment: string) {
    const { data } = await api.post<{ success: boolean; task: WorkflowTask }>(`/workflows/tasks/${taskId}/comment`, { comment });
    return data;
  },

  async getWorkflowHistory(transactionId: string) {
    const { data } = await api.get<WorkflowHistoryResponse>(`/workflows/history/${transactionId}`);
    return data;
  },

  async adminSummary() {
    const { data } = await api.get<{
      success: boolean;
      active_workflow_instances: number;
      pending_approvals: number;
      rejected_workflows: number;
      completed_workflows: number;
      approved_tasks_today: number;
    }>('/workflows/admin/summary');
    return data;
  },

  async adminInstances(params: { page?: number; page_size?: number; status?: string; search?: string }) {
    const { data } = await api.get<{ success: boolean; items: AdminWorkflowRow[]; total: number; page: number; page_size: number }>(
      '/workflows/admin/instances',
      { params },
    );
    return data;
  },

  async adminReassign(taskId: string, assigneeUserId: string) {
    const { data } = await api.post<{ success: boolean; task: WorkflowTask }>(`/workflows/admin/tasks/${taskId}/reassign`, {
      assignee_user_id: assigneeUserId,
    });
    return data;
  },

  async adminForceApprove(taskId: string, comment?: string) {
    const { data } = await api.post<{ success: boolean; workflow_completed?: boolean }>(
      `/workflows/admin/tasks/${taskId}/force-approve`,
      { comment: comment ?? '' },
    );
    return data;
  },

  async adminCancelInstance(instanceId: string) {
    const { data } = await api.post<{ success: boolean }>(`/workflows/admin/instances/${instanceId}/cancel`);
    return data;
  },
};
