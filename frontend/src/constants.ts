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
  Users, 
  Key, 
  BrainCircuit,
  LineChart,
  HardDrive
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  icon: any;
  section: 'main' | 'intelligence' | 'admin';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3, section: 'main' },
  { id: 'repository', label: 'Repository', icon: Database, section: 'main' },
  { id: 'ai-search', label: 'AI Search', icon: Search, section: 'main' },
  { id: 'workflows', label: 'Workflows', icon: Workflow, section: 'main' },
  { id: 'approvals', label: 'Approvals', icon: FileCheck, section: 'main' },
  { id: 'retention', label: 'Retention', icon: Clock, section: 'main' },
  { id: 'audit', label: 'Audit Trail', icon: ShieldCheck, section: 'main' },
  { id: 'copilot', label: 'AI Assistant', icon: MessageSquare, section: 'main' },
  
  { id: 'semantic', label: 'Semantic Search', icon: BrainCircuit, section: 'intelligence' },
  { id: 'rag', label: 'RAG Explorer', icon: FileText, section: 'intelligence' },
  { id: 'analytics', label: 'Analytics', icon: LineChart, section: 'intelligence' },
  
  { id: 'users', label: 'Users', icon: Users, section: 'admin' },
  { id: 'api', label: 'API Integrations', icon: Key, section: 'admin' },
  { id: 'settings', label: 'Settings', icon: Settings, section: 'admin' },
];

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
