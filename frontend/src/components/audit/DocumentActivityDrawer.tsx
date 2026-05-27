import React from 'react';
import { X, Shield } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { auditService } from '../../services/auditService';
import AuditTimeline from './AuditTimeline';

interface DocumentActivityDrawerProps {
  isOpen: boolean;
  documentId: string | null;
  documentTitle?: string;
  onClose: () => void;
}

export default function DocumentActivityDrawer({
  isOpen,
  documentId,
  documentTitle,
  onClose,
}: DocumentActivityDrawerProps) {
  const timelineQ = useQuery({
    queryKey: ['audit', 'document', documentId],
    queryFn: () => auditService.getDocumentTimeline(documentId as string),
    enabled: isOpen && Boolean(documentId),
  });

  return (
    <AnimatePresence>
      {isOpen && documentId ? (
        <>
          <motion.button
            type="button"
            aria-label="Close activity panel"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[55] bg-ultrion-navy/40 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="fixed right-0 top-0 bottom-0 z-[56] w-full max-w-md bg-white border-l border-ultrion-border shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-ultrion-border flex items-center justify-between gap-3 bg-ultrion-bg/30">
              <div className="flex items-center gap-2 min-w-0">
                <Shield className="text-ultrion-accent shrink-0" size={20} />
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-ultrion-text-primary">Document activity</h3>
                  <p className="text-xs text-ultrion-text-muted truncate">
                    {timelineQ.data?.document_title || documentTitle || 'Governance timeline'}
                  </p>
                </div>
              </div>
              <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-ultrion-bg text-ultrion-text-muted">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-ultrion-text-muted mb-4">
                Immutable audit trail
              </p>
              <AuditTimeline items={timelineQ.data?.items ?? []} loading={timelineQ.isLoading} />
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}
