import React from 'react';
import { Hash } from 'lucide-react';
import type { MetadataFieldRow } from '../../services/dmsConfigService';
import { FormRow } from '../forms/AdminFormFields';
import { cn } from '../../lib/utils';

interface DynamicMetadataFormProps {
  schema: MetadataFieldRow[];
  values: Record<string, string>;
  onChange: (field: string, value: string) => void;
  disabled?: boolean;
}

function formatFieldLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const controlClass =
  'enterprise-input w-full min-h-[2.75rem] rounded-xl border-ultrion-border bg-white shadow-sm transition-shadow focus:shadow-md focus:border-ultrion-accent/40';

export default function DynamicMetadataForm({ schema, values, onChange, disabled }: DynamicMetadataFormProps) {
  if (!schema.length) {
    return (
      <div className="rounded-xl border border-dashed border-ultrion-border bg-ultrion-bg/40 px-4 py-5 text-center">
        <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl border border-ultrion-border bg-white text-ultrion-text-muted">
          <Hash size={18} aria-hidden />
        </div>
        <p className="text-sm font-medium text-ultrion-text-primary">No extra fields</p>
        <p className="mt-1 text-xs leading-relaxed text-ultrion-text-muted">
          This document type does not define additional metadata. You can still add a title and description above.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-ultrion-border pb-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ultrion-text-muted">Metadata</p>
          <p className="text-sm font-semibold text-ultrion-text-primary">Type-specific fields</p>
        </div>
        <span className="rounded-full border border-ultrion-border bg-ultrion-bg px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-ultrion-text-muted">
          {schema.length} field{schema.length === 1 ? '' : 's'}
        </span>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {schema.map((f) => {
          const v = values[f.field_name] ?? '';
          const id = `meta-${f.field_name}`;
          const label = formatFieldLabel(f.field_name);

          if (f.field_type === 'boolean') {
            return (
              <React.Fragment key={f.field_name}>
                <FormRow id={id} label={label} required={f.required} hint="Choose one option">
                  <div className="flex flex-wrap gap-2">
                  {[
                    { val: '', label: 'Not set' },
                    { val: 'true', label: 'Yes' },
                    { val: 'false', label: 'No' },
                  ].map((opt) => (
                    <button
                      key={opt.val || 'empty'}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChange(f.field_name, opt.val)}
                      className={cn(
                        'rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-all',
                        v === opt.val
                          ? 'border-ultrion-navy bg-ultrion-navy text-white shadow-sm'
                          : 'border-ultrion-border bg-white text-ultrion-text-muted hover:border-ultrion-accent/30 hover:text-ultrion-text-primary',
                        disabled && 'pointer-events-none opacity-50',
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </FormRow>
              </React.Fragment>
            );
          }

          return (
            <React.Fragment key={f.field_name}>
            <FormRow
              id={id}
              label={label}
              required={f.required}
              hint={`${f.field_type.charAt(0).toUpperCase() + f.field_type.slice(1)}${
                f.field_type === 'select' && f.options?.length ? ` · ${f.options.length} predefined values` : ''
              }`}
            >
              {f.field_type === 'select' && f.options?.length ? (
                <div className="relative">
                  <select
                    id={id}
                    disabled={disabled}
                    className={cn(controlClass, 'appearance-none pr-10')}
                    value={v}
                    onChange={(e) => onChange(f.field_name, e.target.value)}
                  >
                    <option value="">Select an option…</option>
                    {f.options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted">▾</span>
                </div>
              ) : f.field_type === 'number' ? (
                <input
                  id={id}
                  type="number"
                  disabled={disabled}
                  className={controlClass}
                  placeholder="0"
                  value={v}
                  onChange={(e) => onChange(f.field_name, e.target.value)}
                />
              ) : f.field_type === 'date' ? (
                <input
                  id={id}
                  type="date"
                  disabled={disabled}
                  className={cn(controlClass, 'font-mono text-sm')}
                  value={v}
                  onChange={(e) => onChange(f.field_name, e.target.value)}
                />
              ) : (
                <input
                  id={id}
                  type="text"
                  disabled={disabled}
                  className={controlClass}
                  placeholder={`Enter ${label.toLowerCase()}`}
                  value={v}
                  onChange={(e) => onChange(f.field_name, e.target.value)}
                />
              )}
            </FormRow>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
