import {
  BarChart3,
  Database,
  Search,
  Workflow,
  FileCheck,
  Clock,
  ShieldCheck,
  MessageSquare,
  FileText,
  Settings,
  Key,
  BrainCircuit,
  LineChart,
  LayoutDashboard,
  Building2,
  PackageSearch,
} from 'lucide-react';

export type NavSectionKey = 'main' | 'intelligence' | 'enterprise';

export interface NavItem {
  id: string;
  label: string;
  icon: typeof BarChart3;
  section: NavSectionKey;
  /** Relative path under the app root, e.g. `admin/dashboard` */
  path: string;
}

export const MAIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3, section: 'main', path: 'dashboard' },
  { id: 'repository', label: 'Repository', icon: Database, section: 'main', path: 'repository' },
  {
    id: 'procurement',
    label: 'Procurement',
    icon: PackageSearch,
    section: 'main',
    path: 'procurement',
  },
  { id: 'ai-search', label: 'AI Search', icon: Search, section: 'main', path: 'ai-search' },
  { id: 'workflows', label: 'Workflows', icon: Workflow, section: 'main', path: 'workflows' },
  { id: 'approvals', label: 'Approvals', icon: FileCheck, section: 'main', path: 'approvals' },
  { id: 'copilot', label: 'AI Assistant', icon: MessageSquare, section: 'main', path: 'copilot' },
];

export const INTEL_NAV: NavItem[] = [
  { id: 'semantic', label: 'Semantic Search', icon: BrainCircuit, section: 'intelligence', path: 'semantic' },
  { id: 'rag', label: 'RAG Explorer', icon: FileText, section: 'intelligence', path: 'rag' },
  { id: 'analytics', label: 'Analytics', icon: LineChart, section: 'intelligence', path: 'analytics' },
];

/** Super administrator control plane */
export const ENTERPRISE_SUPER_NAV: NavItem[] = [
  { id: 'admin-dashboard', label: 'Admin Overview', icon: LayoutDashboard, section: 'enterprise', path: 'admin/dashboard' },
  { id: 'admin-companies', label: 'Companies', icon: Building2, section: 'enterprise', path: 'admin/companies' },
  { id: 'retention', label: 'Retention Policies', icon: Clock, section: 'enterprise', path: 'retention' },
  { id: 'audit', label: 'Audit Control', icon: ShieldCheck, section: 'enterprise', path: 'audit' },
  { id: 'api', label: 'API Integrations', icon: Key, section: 'enterprise', path: 'api' },
  { id: 'settings', label: 'System Settings', icon: Settings, section: 'enterprise', path: 'settings' },
];

export const COMPANY_ADMIN_NAV: NavItem[] = [
  { id: 'admin-companies', label: 'Organization', icon: Building2, section: 'enterprise', path: 'admin/companies' },
];

const ALL_KNOWN: NavItem[] = [
  ...MAIN_NAV,
  ...INTEL_NAV,
  ...ENTERPRISE_SUPER_NAV,
  ...COMPANY_ADMIN_NAV,
];

export function sidebarNavForRole(role: string | undefined): NavItem[] {
  const core = [...MAIN_NAV, ...INTEL_NAV];
  if (role === 'super_admin') return [...core, ...ENTERPRISE_SUPER_NAV];
  if (role === 'company_admin') return [...core, ...COMPANY_ADMIN_NAV];
  return core;
}

export function findNavLabel(moduleId: string): string {
  const hit = ALL_KNOWN.find((i) => i.id === moduleId);
  return hit?.label ?? moduleId;
}

/** Routes rendered as module placeholders (excludes real feature pages). */
export function placeholderRoutes(): { path: string; moduleId: string }[] {
  const m = new Map<string, string>();
  for (const item of ALL_KNOWN) {
    if (item.path === 'dashboard' || item.path === 'repository' || item.path === 'procurement' || item.path.startsWith('admin/')) continue;
    if (!m.has(item.path)) m.set(item.path, item.id);
  }
  return Array.from(m.entries()).map(([path, moduleId]) => ({ path, moduleId }));
}

export const SUPER_ONLY_PATHS = new Set(['retention', 'audit', 'settings', 'api']);

export const MOCK_TRANSACTIONS = [
  { id: 'TXN-90210', po: 'PO-7782', wb: 'WB-9901', grn: 'GRN-442', invoice: 'INV-1102', docs: 4, activity: 'Final Approval', status: 'Ready' },
  { id: 'TXN-90211', po: 'PO-7783', wb: 'WB-9902', grn: 'GRN-443', invoice: 'INV-1103', docs: 2, activity: 'AI Processing', status: 'Processing' },
  { id: 'TXN-90212', po: 'PO-7784', wb: 'WB-9903', grn: 'GRN-444', invoice: 'INV-1104', docs: 7, activity: 'Compliance Flagged', status: 'Attention' },
  { id: 'TXN-90213', po: 'PO-7785', wb: 'WB-9904', grn: 'GRN-445', invoice: 'INV-1105', docs: 3, activity: 'Archived', status: 'Safe' },
  { id: 'TXN-90214', po: 'PO-7786', wb: 'WB-9905', grn: 'GRN-446', invoice: 'INV-1106', docs: 5, activity: 'Retention Check', status: 'Safe' },
];

export const MOCK_REPORTS = [
  { label: 'Total Documents', value: '1.2M', growth: '+12%', sub: 'vs last month' },
  { label: 'AI Classified', value: '98.2%', growth: '+2.4%', sub: 'Precision rate' },
  { label: 'Active Workflows', value: '452', growth: '-5%', sub: 'Pending action' },
  { label: 'Compliance Score', value: '94/100', growth: '+1', sub: 'Enterprise risk' },
];

export const ASSIGNABLE_ROLES = [
  { value: 'company_admin', label: 'Company admin' },
  { value: 'manager', label: 'Manager' },
  { value: 'employee', label: 'Employee' },
  { value: 'viewer', label: 'Viewer' },
];

export const SUPER_ASSIGNABLE_ROLES = [{ value: 'super_admin', label: 'Super admin' }, ...ASSIGNABLE_ROLES];
