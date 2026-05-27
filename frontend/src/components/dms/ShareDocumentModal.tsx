import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Share2, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { dmsConfigService } from '../../services/dmsConfigService';
import { dmsDocumentService, type RepositoryDocumentRow } from '../../services/dmsDocumentService';
import { userService } from '../../services/userService';
import { extractApiError } from '../../lib/axios';
import { FormRow } from '../forms/AdminFormFields';

interface ShareDocumentModalProps {
  isOpen: boolean;
  document: RepositoryDocumentRow | null;
  onClose: () => void;
}

export default function ShareDocumentModal({ isOpen, document, onClose }: ShareDocumentModalProps) {
  const qc = useQueryClient();
  const docId = document?.id ?? '';
  const companyId = document?.company_id ?? '';

  const [shareType, setShareType] = useState<'user' | 'department'>('user');
  const [permission, setPermission] = useState<'view' | 'edit'>('view');
  const [userTargetId, setUserTargetId] = useState('');
  const [deptTargetId, setDeptTargetId] = useState('');
  const [expiresAt, setExpiresAt] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setShareType('user');
    setPermission('view');
    setUserTargetId('');
    setDeptTargetId('');
    setExpiresAt('');
  }, [isOpen]);

  const usersQ = useQuery({
    queryKey: ['dms', 'share', 'users', companyId],
    queryFn: async () => {
      if (!companyId) return [];
      const res = await userService.list({ company_id: companyId });
      // res = { success, items }
      return res.items;
    },
    enabled: isOpen && Boolean(companyId),
  });

  const deptsQ = useQuery({
    queryKey: ['dms', 'share', 'depts'],
    queryFn: async () => {
      const { data } = await dmsConfigService.workspaceDepartments();
      return data.items;
    },
    enabled: isOpen,
  });

  const shareM = useMutation({
    mutationFn: async () => {
      if (!docId) throw new Error('Missing document id');
      if (shareType === 'user' && !userTargetId) throw new Error('Select a user');
      if (shareType === 'department' && !deptTargetId) throw new Error('Select a department');

      const payload = {
        share_type: shareType,
        permission,
        shared_user_id: shareType === 'user' ? userTargetId : null,
        shared_department_id: shareType === 'department' ? deptTargetId : null,
        expires_at: expiresAt ? expiresAt : null,
      };
      return dmsDocumentService.share(docId, payload);
    },
    onSuccess: async () => {
      toast.success('Document shared');
      await qc.invalidateQueries({ queryKey: ['dms', 'documents'] });
      onClose();
    },
    onError: (e) => toast.error(extractApiError(e, 'Share failed')),
  });

  const canShare = Boolean(docId && ((shareType === 'user' && userTargetId) || (shareType === 'department' && deptTargetId)) && !shareM.isPending);

  if (!isOpen || !document) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ultrion-navy/70 backdrop-blur-sm">
      <div className="bg-white w-full max-w-2xl max-h-[92vh] rounded-2xl border border-ultrion-border shadow-xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-ultrion-border flex justify-between items-center shrink-0">
          <div className="flex items-center gap-3">
            <Share2 size={20} className="text-ultrion-accent" />
            <div>
              <h3 className="text-lg font-semibold text-ultrion-text-primary">Share document</h3>
              <p className="text-xs text-ultrion-text-muted truncate">{document.original_name}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-ultrion-bg text-ultrion-text-muted">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <FormRow id="share-type" label="Share with">
            <select
              className="enterprise-input"
              value={shareType}
              onChange={(e) => {
                const v = e.target.value as 'user' | 'department';
                setShareType(v);
                setUserTargetId('');
                setDeptTargetId('');
              }}
            >
              <option value="user">User</option>
              <option value="department">Department</option>
            </select>
          </FormRow>

          {shareType === 'user' ? (
            <FormRow id="share-user" label="Select user">
              <select
                className="enterprise-input"
                value={userTargetId}
                onChange={(e) => setUserTargetId(e.target.value)}
              >
                <option value="">Select user…</option>
                {(usersQ.data ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name || u.email} ({u.role})
                  </option>
                ))}
              </select>
            </FormRow>
          ) : (
            <FormRow id="share-dept" label="Select department">
              <select
                className="enterprise-input"
                value={deptTargetId}
                onChange={(e) => setDeptTargetId(e.target.value)}
              >
                <option value="">Select department…</option>
                {(deptsQ.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </FormRow>
          )}

          <div className="grid gap-5 md:grid-cols-2">
            <FormRow id="share-perm" label="Access level">
              <select className="enterprise-input" value={permission} onChange={(e) => setPermission(e.target.value as 'view' | 'edit')}>
                <option value="view">View Only</option>
                <option value="edit">Edit Access</option>
              </select>
            </FormRow>
            <FormRow id="share-exp" label="Expiry date (optional)">
              <input className="enterprise-input" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </FormRow>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-ultrion-border flex justify-end gap-3 shrink-0">
          <button
            type="button"
            className="rounded-xl border border-ultrion-border bg-white px-5 py-3 text-sm font-bold text-ultrion-text-primary hover:border-ultrion-accent/30 disabled:opacity-50"
            onClick={onClose}
            disabled={shareM.isPending}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-xl border border-white/10 bg-ultrion-navy px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-ultrion-navy/90 disabled:opacity-50"
            onClick={() => shareM.mutate()}
            disabled={!canShare}
          >
            {shareM.isPending ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="animate-spin" size={18} />
                Sharing…
              </span>
            ) : (
              'Share'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

