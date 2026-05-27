import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Clock, Loader2, Plus, RefreshCw, Shield, X } from 'lucide-react';
import { toast } from 'sonner';
import { retentionService, type ArchivedDocumentRow, type RetentionPolicy } from '../../services/retentionService';
import { extractApiError } from '../../lib/axios';
import TableRowActions from '../common/TableRowActions';

const DOC_TYPES = ['PO', 'GRN', 'WB', 'INV'] as const;

export default function AdminRetentionPage() {
  const qc = useQueryClient();
  const [modal, setModal] = useState(false);
  const [name, setName] = useState('');
  const [days, setDays] = useState(365);
  const [types, setTypes] = useState<string[]>(['INV']);
  const [autoArchive, setAutoArchive] = useState(false);
  const [legalHold, setLegalHold] = useState(true);
  const [editPolicy, setEditPolicy] = useState<RetentionPolicy | null>(null);
  const [editName, setEditName] = useState('');
  const [editDays, setEditDays] = useState(365);

  const dashQ = useQuery({ queryKey: ['retention', 'dashboard'], queryFn: () => retentionService.dashboard() });
  const polQ = useQuery({ queryKey: ['retention', 'policies'], queryFn: () => retentionService.listPolicies() });
  const archQ = useQuery({
    queryKey: ['retention', 'archived', 1],
    queryFn: () => retentionService.listArchived({ page: 1, page_size: 50 }),
  });

  const createM = useMutation({
    mutationFn: () =>
      retentionService.createPolicy({
        policy_name: name.trim(),
        document_types: types,
        retention_days: days,
        auto_archive: autoArchive,
        auto_delete: false,
        legal_hold_enabled: legalHold,
      }),
    onSuccess: async () => {
      toast.success('Policy created');
      setModal(false);
      setName('');
      await qc.invalidateQueries({ queryKey: ['retention'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Create failed')),
  });

  const applyM = useMutation({
    mutationFn: (id: string) => retentionService.applyPolicy(id),
    onSuccess: async (d) => {
      toast.success(`Archived ${d.archived_count ?? 0} document(s)`);
      await qc.invalidateQueries({ queryKey: ['retention'] });
      await qc.invalidateQueries({ queryKey: ['procurement'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Apply failed')),
  });

  const processM = useMutation({
    mutationFn: () => retentionService.processAll(),
    onSuccess: async (d) => {
      toast.success(`Engine processed — archived ${d.archived_count ?? 0}`);
      await qc.invalidateQueries({ queryKey: ['retention'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Process failed')),
  });

  const disableM = useMutation({
    mutationFn: (id: string) => retentionService.updatePolicy(id, { is_active: false }),
    onSuccess: async () => {
      toast.success('Policy disabled');
      await qc.invalidateQueries({ queryKey: ['retention'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const updatePolicyM = useMutation({
    mutationFn: () =>
      retentionService.updatePolicy(editPolicy!.id, {
        policy_name: editName.trim(),
        retention_days: editDays,
      }),
    onSuccess: async () => {
      toast.success('Policy updated');
      setEditPolicy(null);
      await qc.invalidateQueries({ queryKey: ['retention'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Update failed')),
  });

  const restoreM = useMutation({
    mutationFn: (id: string) => retentionService.restore(id),
    onSuccess: async () => {
      toast.success('Document restored');
      await qc.invalidateQueries({ queryKey: ['retention'] });
      await qc.invalidateQueries({ queryKey: ['procurement'] });
    },
    onError: (e) => toast.error(extractApiError(e, 'Restore failed')),
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">Retention & archive</h2>
          <p className="text-sm text-ultrion-text-secondary mt-1">Policies, legal hold, and cold storage lifecycle.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => processM.mutate()}
            disabled={processM.isPending}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-ultrion-border bg-white text-sm font-bold text-ultrion-text-primary hover:border-ultrion-accent disabled:opacity-40"
          >
            {processM.isPending ? <Loader2 className="animate-spin" size={18} /> : <RefreshCw size={18} />}
            Run retention engine
          </button>
          <button
            type="button"
            onClick={() => setModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-ultrion-navy text-white text-sm font-bold shadow-sm hover:opacity-95"
          >
            <Plus size={18} />
            New policy
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          { label: 'Active policies', value: dashQ.data?.active_policies ?? '—', icon: Shield },
          { label: 'Archived documents', value: dashQ.data?.archived_documents ?? '—', icon: Archive },
          { label: 'Legal hold', value: dashQ.data?.legal_hold_documents ?? '—', icon: Shield },
          { label: 'Expiring horizon', value: dashQ.data?.expiring_soon ?? '—', icon: Clock },
        ].map((c) => (
          <div key={c.label} className="enterprise-card p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">{c.label}</p>
                <p className="text-3xl font-semibold text-ultrion-text-primary mt-2 tabular-nums">{c.value}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent shrink-0">
                <c.icon size={20} />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="px-5 py-4 border-b border-ultrion-border">
          <h3 className="text-sm font-bold text-ultrion-text-primary">Retention policies</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header">Policy</th>
                <th className="table-header">Doc types</th>
                <th className="table-header">Days</th>
                <th className="table-header">Auto archive</th>
                <th className="table-header">Legal hold</th>
                <th className="table-header">Status</th>
                <th className="table-header text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(polQ.data?.items ?? []).map((p: RetentionPolicy) => (
                <tr key={p.id} className="border-b border-ultrion-border">
                  <td className="table-cell font-semibold text-sm">{p.policy_name}</td>
                  <td className="table-cell text-xs">{(p.document_types ?? []).join(', ')}</td>
                  <td className="table-cell text-sm tabular-nums">{p.retention_days}</td>
                  <td className="table-cell text-xs">{p.auto_archive ? 'Yes' : 'No'}</td>
                  <td className="table-cell text-xs">{p.legal_hold_enabled ? 'Yes' : 'No'}</td>
                  <td className="table-cell">
                    <span
                      className={
                        p.is_active
                          ? 'text-[10px] font-bold uppercase px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'text-[10px] font-bold uppercase px-2 py-1 rounded-md border border-ultrion-border bg-ultrion-bg text-ultrion-text-muted'
                      }
                    >
                      {p.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="table-cell text-right">
                    <TableRowActions
                      onEdit={() => {
                        setEditPolicy(p);
                        setEditName(p.policy_name);
                        setEditDays(p.retention_days);
                      }}
                      onDelete={() => {
                        if (!window.confirm(`Disable policy "${p.policy_name}"?`)) return;
                        disableM.mutate(p.id);
                      }}
                      deleteLabel="Disable"
                      disableDelete={!p.is_active}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(polQ.data?.items ?? []).length === 0 && !polQ.isLoading && (
            <p className="text-sm text-ultrion-text-muted px-5 py-8">No policies yet.</p>
          )}
        </div>
      </div>

      <div className="enterprise-card overflow-hidden">
        <div className="px-5 py-4 border-b border-ultrion-border">
          <h3 className="text-sm font-bold text-ultrion-text-primary">Archived documents</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header">File</th>
                <th className="table-header">Transaction</th>
                <th className="table-header">Archived</th>
                <th className="table-header text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(archQ.data?.items ?? []).map((a: ArchivedDocumentRow) => (
                <tr key={a.id} className="border-b border-ultrion-border">
                  <td className="table-cell text-sm">{a.original_name || a.file_name}</td>
                  <td className="table-cell text-xs font-mono">{a.public_transaction_id || a.transaction_id}</td>
                  <td className="table-cell text-xs text-ultrion-text-secondary">
                    {a.archived_at ? new Date(a.archived_at).toLocaleString() : '—'}
                  </td>
                  <td className="table-cell text-right">
                    <TableRowActions
                      editLabel="Restore"
                      onEdit={() => restoreM.mutate(a.id)}
                      onDelete={() => {}}
                      hideDelete
                      disableEdit={!a.restore_available || restoreM.isPending}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl border border-ultrion-border shadow-xl p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-semibold">Create policy</h3>
              <button type="button" onClick={() => setModal(false)} className="p-2 rounded-lg hover:bg-ultrion-bg">
                <X size={20} />
              </button>
            </div>
            <div>
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase">Policy name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-2 w-full h-11 rounded-xl border border-ultrion-border px-3 text-sm"
                placeholder="e.g. Invoice retention"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase">Retention days</label>
              <input
                type="number"
                min={1}
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                className="mt-2 w-full h-11 rounded-xl border border-ultrion-border px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase">Document types</label>
              <div className="mt-2 flex flex-wrap gap-2">
                {DOC_TYPES.map((t) => (
                  <label key={t} className="inline-flex items-center gap-2 text-sm border border-ultrion-border rounded-lg px-3 py-1.5">
                    <input
                      type="checkbox"
                      checked={types.includes(t)}
                      onChange={() =>
                        setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]))
                      }
                    />
                    {t}
                  </label>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={autoArchive} onChange={(e) => setAutoArchive(e.target.checked)} />
              Auto archive when engine runs
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={legalHold} onChange={(e) => setLegalHold(e.target.checked)} />
              Legal hold awareness on policy
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(false)} className="px-4 py-2 rounded-xl border text-sm font-bold">
                Cancel
              </button>
              <button
                type="button"
                disabled={!name.trim() || types.length === 0 || createM.isPending}
                onClick={() => createM.mutate()}
                className="px-4 py-2 rounded-xl bg-ultrion-navy text-white text-sm font-bold disabled:opacity-40"
              >
                {createM.isPending ? <Loader2 className="animate-spin inline" size={16} /> : null}
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {editPolicy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl border border-ultrion-border shadow-xl p-6 space-y-4">
            <h3 className="text-lg font-semibold">Edit policy</h3>
            <div>
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase">Policy name</label>
              <input
                className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase">Retention days</label>
              <input
                type="number"
                min={1}
                className="mt-2 w-full h-11 rounded-xl border border-ultrion-border bg-ultrion-bg px-3 text-sm"
                value={editDays}
                onChange={(e) => setEditDays(Number(e.target.value))}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditPolicy(null)} className="px-4 py-2 rounded-xl border text-sm font-bold">
                Cancel
              </button>
              <button
                type="button"
                disabled={updatePolicyM.isPending || !editName.trim()}
                onClick={() => updatePolicyM.mutate()}
                className="px-4 py-2 rounded-xl bg-ultrion-navy text-white text-sm font-bold disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
