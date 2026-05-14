import React from 'react';
import { cn } from '../../lib/utils';

/** Red asterisk for required fields (enterprise forms). */
export function RequiredMark() {
  return (
    <span className="text-red-500 font-bold" aria-hidden>
      *
    </span>
  );
}

interface FormRowProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}

export function FormRow({ id, label, required, hint, error, children }: FormRowProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest flex items-center gap-1"
      >
        {label}
        {required ? <RequiredMark /> : null}
      </label>
      <div className="mt-2">{children}</div>
      {hint && !error ? <p className="text-[11px] text-ultrion-text-muted mt-1.5 leading-snug">{hint}</p> : null}
      {error ? <p className="text-[11px] text-red-600 font-semibold mt-1.5 leading-snug">{error}</p> : null}
    </div>
  );
}

/** Text / select styling for DMS admin configuration pages (clear border + spacing). */
export const dmsAdminControlClass = cn(
  'enterprise-input min-h-11 w-full rounded-xl border border-ultrion-border bg-white',
  'px-3.5 py-2.5 text-sm text-ultrion-text-primary shadow-sm outline-none transition-[border-color,box-shadow]',
  'focus:border-ultrion-accent/45 focus:shadow-md placeholder:text-ultrion-text-muted/80 disabled:cursor-not-allowed disabled:opacity-50',
);

export function formInputClass(error?: string) {
  return cn(
    'w-full h-10 rounded-xl border bg-ultrion-bg px-3 text-sm outline-none transition-colors',
    error ? 'border-red-300 focus:border-red-400 focus:ring-2 focus:ring-red-100' : 'border-ultrion-border focus:border-ultrion-accent',
  );
}

export const COMPANY_FIELD_HINTS = {
  company_name: 'Required. 1–200 characters after trim.',
  company_code: 'Required. 1–32 characters. Stored in uppercase (e.g. MPL).',
  industry: 'Required. 1–120 characters (e.g. Manufacturing).',
} as const;

export const STAFF_FIELD_HINTS = {
  full_name: 'Required. 1–120 characters.',
  email: 'Required. Valid corporate email address.',
  password: 'Required. Minimum 8 characters (matches server policy).',
  role: 'Required. Defines access in Ultrion DMS.',
  department: 'Optional. Pick a department configured for this organization in DMS (repository access uses this name).',
  designation: 'Optional. Job title on record.',
} as const;
