import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { dmsConfigService } from '../../services/dmsConfigService';
import type { AccessScope } from '../../lib/accessControl';
import { cn } from '../../lib/utils';

const SCOPE_OPTIONS: { value: AccessScope; label: string }[] = [
  { value: 'department', label: 'Department only' },
  { value: 'custom', label: 'Selected departments' },
  { value: 'company', label: 'Entire company' },
];

export interface UserAccessControlValue {
  access_scope: AccessScope;
  allowed_department_ids: string[];
  can_view_all_company_documents: boolean;
  can_manage_all_company_documents: boolean;
}

type Props = {
  companyId: string;
  value: UserAccessControlValue;
  onChange: (next: UserAccessControlValue) => void;
  className?: string;
};

export function UserAccessControlFields({ companyId, value, onChange, className }: Props) {
  const departmentsQ = useQuery({
    queryKey: ['dms', 'departments', companyId],
    queryFn: async () => (await dmsConfigService.departments({ company_id: companyId })).data,
    enabled: Boolean(companyId),
  });

  const departments = departmentsQ.data?.items ?? [];

  const toggleDepartment = (id: string) => {
    const set = new Set(value.allowed_department_ids);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    onChange({ ...value, allowed_department_ids: [...set] });
  };

  const setScope = (scope: AccessScope) => {
    onChange({
      ...value,
      access_scope: scope,
      can_view_all_company_documents: scope === 'company',
      allowed_department_ids: scope === 'custom' ? value.allowed_department_ids : [],
    });
  };

  return (
    <div className={cn('space-y-4 pt-2 border-t border-ultrion-border', className)}>
      <div>
        <p className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Access control</p>
        <p className="mt-1 text-[11px] text-ultrion-text-muted">
          Controls which departments and documents this user can access.
        </p>
      </div>

      <div>
        <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Access scope</label>
        <select
          value={value.access_scope}
          onChange={(e) => setScope(e.target.value as AccessScope)}
          className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm outline-none focus:border-ultrion-accent"
        >
          {SCOPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {value.access_scope === 'custom' && (
        <div>
          <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
            Allowed departments
          </label>
          {departmentsQ.isLoading ? (
            <p className="mt-2 text-xs text-ultrion-text-muted">Loading departments…</p>
          ) : departments.length === 0 ? (
            <p className="mt-2 text-xs text-amber-800">Configure departments in DMS settings first.</p>
          ) : (
            <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-ultrion-border bg-ultrion-bg/50 p-3 space-y-2">
              {departments.map((d) => (
                <label key={d.id} className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={value.allowed_department_ids.includes(d.id)}
                    onChange={() => toggleDepartment(d.id)}
                    className="rounded border-ultrion-border"
                  />
                  <span>{d.name}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {value.access_scope === 'company' && (
        <span className="inline-flex items-center text-[10px] font-bold px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 uppercase tracking-wide">
          Can access all company documents
        </span>
      )}
    </div>
  );
}
