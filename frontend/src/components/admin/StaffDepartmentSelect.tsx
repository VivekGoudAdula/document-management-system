import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { dmsConfigService } from '../../services/dmsConfigService';
import { cn } from '../../lib/utils';

type Props = {
  id: string;
  companyId: string | null | undefined;
  /** Selected department Mongo id. */
  departmentId: string;
  /** Fallback label when editing legacy users (name only, no id yet). */
  legacyDepartmentName?: string;
  onChange: (departmentId: string, departmentName: string) => void;
  className: string;
  disabled?: boolean;
  'aria-invalid'?: boolean | 'true' | 'false';
};

/**
 * Department picker scoped to one company — stores department id (required for employee portal).
 */
export function StaffDepartmentSelect({
  id,
  companyId,
  departmentId,
  legacyDepartmentName,
  onChange,
  className,
  disabled,
  ...rest
}: Props) {
  const q = useQuery({
    queryKey: ['dms', 'departments', companyId ?? ''],
    queryFn: async () => (await dmsConfigService.departments({ company_id: companyId! })).data,
    enabled: Boolean(companyId?.trim()),
  });

  const items = (q.data?.items ?? []).filter((d) => d.is_active !== false);
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const legacy = legacyDepartmentName?.trim() ?? '';
  const legacyKnown = legacy ? sorted.some((d) => d.id === departmentId || d.name.toLowerCase() === legacy.toLowerCase()) : true;
  const showLegacy = Boolean(legacy && !departmentId && !legacyKnown);

  const busy = Boolean(companyId?.trim()) && q.isLoading;
  const canPick = Boolean(companyId?.trim()) && !busy;

  return (
    <div className="relative">
      <select
        id={id}
        value={departmentId}
        onChange={(e) => {
          const nextId = e.target.value;
          const row = sorted.find((d) => d.id === nextId);
          onChange(nextId, row?.name ?? '');
        }}
        disabled={disabled || !canPick}
        className={cn(className, !companyId?.trim() && 'cursor-not-allowed opacity-60')}
        aria-invalid={rest['aria-invalid']}
      >
        <option value="">{companyId?.trim() ? 'Select department…' : 'Select an organization first'}</option>
        {showLegacy ? (
          <option value="" disabled>
            {legacy} (assign a department below)
          </option>
        ) : null}
        {sorted.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      {busy ? (
        <span className="pointer-events-none absolute right-9 top-1/2 -translate-y-1/2 text-ultrion-text-muted" aria-hidden>
          <Loader2 className="size-4 animate-spin" />
        </span>
      ) : null}
    </div>
  );
}
