import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { workflowService } from '../../services/workflowService';
import { cn } from '../../lib/utils';

const ROLE_LABELS: Record<string, string> = {
  employee: 'Employee',
  department_poc: 'Department POC',
  company_admin: 'Company Admin',
};

type Props = {
  id: string;
  companyId: string;
  departmentId?: string;
  value: string;
  onChange: (userId: string, role: string) => void;
  className?: string;
  disabled?: boolean;
};

export default function ApproverSelector({
  id,
  companyId,
  departmentId,
  value,
  onChange,
  className,
  disabled,
}: Props) {
  const q = useQuery({
    queryKey: ['workflows', 'approver-directory', companyId, departmentId],
    queryFn: () => workflowService.approverDirectory(companyId, departmentId),
    enabled: Boolean(companyId) && Boolean(departmentId),
  });

  const departments = q.data?.departments ?? [];
  const noDepartment = !departmentId;

  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        onChange={(e) => {
          const opt = e.target.selectedOptions[0];
          onChange(e.target.value, opt?.dataset.role ?? 'employee');
        }}
        disabled={disabled || !companyId || noDepartment || q.isLoading}
        className={cn(className, (!companyId || noDepartment) && 'opacity-60 cursor-not-allowed')}
      >
        <option value="">
          {noDepartment ? 'Select department first…' : 'Select approver…'}
        </option>
        {departments.map((group) => (
          <optgroup key={group.department} label={group.department}>
            {group.users.map((u) => (
              <option key={u.id} value={u.id} data-role={u.role}>
                {u.full_name} — {ROLE_LABELS[u.role] ?? u.role}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {q.isLoading ? (
        <span className="pointer-events-none absolute right-9 top-1/2 -translate-y-1/2 text-ultrion-text-muted">
          <Loader2 className="size-4 animate-spin" />
        </span>
      ) : null}
    </div>
  );
}
