import { api } from '../lib/axios';

export interface DepartmentRow {
  id: string;
  company_id: string | null;
  name: string;
  description: string;
  is_active: boolean;
  created_at?: string;
}

export interface CategoryRow {
  id: string;
  company_id: string | null;
  department_id: string | null;
  name: string;
  description: string;
  workflow_template_id?: string | null;
  is_active: boolean;
}

export interface MetadataFieldRow {
  field_name: string;
  field_type: 'text' | 'number' | 'date' | 'select' | 'boolean';
  required: boolean;
  options?: string[];
}

export interface WorkflowLevelInput {
  level_order: number;
  stage_name: string;
  approver_user_id: string;
  approver_role: string;
}

export interface DocumentTypeWorkflowInput {
  workflow_name: string;
  description?: string;
  levels: WorkflowLevelInput[];
}

export interface DocumentTypeRow {
  id: string;
  company_id: string | null;
  department_id: string | null;
  category_id: string | null;
  name: string;
  code: string;
  description: string;
  allowed_extensions: string[];
  workflow_required?: boolean;
  workflow_template_id?: string | null;
  retention_policy_id?: string | null;
  metadata_schema: MetadataFieldRow[];
  is_active: boolean;
}

export const dmsConfigService = {
  departments(params?: { company_id?: string }) {
    return api.get<{ success: boolean; items: DepartmentRow[] }>('/admin/dms/departments', { params });
  },
  createDepartment(body: { company_id?: string; name: string; description?: string }) {
    return api.post<{ success: boolean; department: DepartmentRow }>('/admin/dms/departments', body);
  },
  updateDepartment(id: string, body: { name?: string; description?: string; is_active?: boolean }) {
    return api.put<{ success: boolean; department: DepartmentRow }>(`/admin/dms/departments/${id}`, body);
  },
  categories(params?: { company_id?: string; department_id?: string }) {
    return api.get<{ success: boolean; items: CategoryRow[] }>('/admin/dms/categories', { params });
  },
  createCategory(body: {
    company_id?: string;
    department_id: string;
    name: string;
    description?: string;
    workflow_template_id?: string | null;
  }) {
    return api.post<{ success: boolean; category: CategoryRow }>('/admin/dms/categories', body);
  },
  updateCategory(id: string, body: Record<string, unknown>) {
    return api.put<{ success: boolean; category: CategoryRow }>(`/admin/dms/categories/${id}`, body);
  },
  documentTypes(params?: { company_id?: string; department_id?: string; category_id?: string }) {
    return api.get<{ success: boolean; items: DocumentTypeRow[] }>('/admin/dms/document-types', { params });
  },
  createDocumentType(body: {
    department_id: string;
    category_id: string;
    name: string;
    code: string;
    description?: string;
    allowed_extensions?: string[];
    metadata_schema?: MetadataFieldRow[];
    workflow_required?: boolean;
    workflow_template_id?: string | null;
    workflow?: DocumentTypeWorkflowInput;
  }) {
    return api.post<{ success: boolean; document_type: DocumentTypeRow }>('/admin/dms/document-types', body);
  },
  updateDocumentType(id: string, body: Record<string, unknown>) {
    return api.put<{ success: boolean; document_type: DocumentTypeRow }>(`/admin/dms/document-types/${id}`, body);
  },
  getDocumentTypeSchema(id: string) {
    return api.get<{ success: boolean; document_type: DocumentTypeRow }>(`/dms/document-types/${id}`);
  },
  /** Departments the signed-in user may browse (ABAC access scope). */
  workspaceDepartments() {
    return api.get<{ success: boolean; items: DepartmentRow[] }>('/dms/departments');
  },
  /** Employee / department POC — scoped to assigned department only. */
  workspaceCategories(params: { department_id: string }) {
    return api.get<{ success: boolean; items: CategoryRow[] }>('/dms/categories', { params });
  },
  workspaceDocumentTypes(params: { department_id: string; category_id?: string }) {
    return api.get<{ success: boolean; items: DocumentTypeRow[] }>('/dms/document-types', { params });
  },
};
