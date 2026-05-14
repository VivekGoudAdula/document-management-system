import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { dmsConfigService } from '../../services/dmsConfigService';
import { cn } from '../../lib/utils';

type Props = {
  id: string;
  companyId: string | null | undefined;
  value: string;
  onChange: (value: string) => void;
  className: string;
  disabled?: boolean;
  'aria-invalid'?: boolean | 'true' | 'false';
};

/**
 * Department names from DMS config for one company (matches how the API scopes employees).
 */
export function StaffDepartmentSelect({ id, companyId, value, onChange, className, disabled, ...rest }: Props) {
  const q = useQuery({
    queryKey: ['dms', 'departments', companyId ?? ''],
    queryFn: async () => (await dmsConfigService.departments({ company_id: companyId! })).data,
    enabled: Boolean(companyId?.trim()),
  });

  const items = (q.data?.items ?? []).filter((d) => d.is_active !== false);
  const names = [...new Set(items.map((d) => d.name.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' }),
  );

  const vTrim = value.trim();
  const matchName = vTrim ? names.find((n) => n.toLowerCase() === vTrim.toLowerCase()) : '';
  const legacy = Boolean(vTrim && !matchName);
  const selectValue = legacy ? vTrim : matchName || '';

  const busy = Boolean(companyId?.trim()) && q.isLoading;
  const canPick = Boolean(companyId?.trim()) && !busy;

  return (
    <div className="relative">
      <select
        id={id}
        value={selectValue}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || !canPick}
        className={cn(className, !companyId?.trim() && 'cursor-not-allowed opacity-60')}
        aria-invalid={rest['aria-invalid']}
      >
        <option value="">{companyId?.trim() ? 'No department' : 'Select an organization first'}</option>
        {legacy ? (
          <option value={vTrim}>
            {vTrim} (not in directory — choose below to replace, or keep)
          </option>
        ) : null}
        {names.map((name) => (
          <option key={name} value={name}>
            {name}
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
