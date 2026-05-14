import React from 'react';
import { Building2, Clock, Sparkles, SlidersHorizontal } from 'lucide-react';

export default function AdminSettingsPage() {
  return (
    <div className="p-8 space-y-8">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">System settings</h2>
        <p className="text-sm text-ultrion-text-secondary mt-1 max-w-3xl">
          Configure organization branding, retention policies, AI connectors, and platform defaults. Changes apply
          tenant-wide after validation.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="enterprise-card p-6 space-y-3">
          <div className="w-10 h-10 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent">
            <Building2 size={20} />
          </div>
          <h3 className="text-sm font-bold text-ultrion-text-primary">Organization branding</h3>
          <p className="text-xs text-ultrion-text-secondary leading-relaxed">
            Logo, legal name, and workspace naming will be surfaced across procurement PDFs and employee portals.
            Configuration API is wired in a later release.
          </p>
        </div>

        <div className="enterprise-card p-6 space-y-3">
          <div className="w-10 h-10 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent">
            <Clock size={20} />
          </div>
          <h3 className="text-sm font-bold text-ultrion-text-primary">Retention configuration</h3>
          <p className="text-xs text-ultrion-text-secondary leading-relaxed">
            Define hot, warm, and cold storage tiers plus legal hold exceptions. Use the Retention Policies module for
            detailed rule authoring.
          </p>
        </div>

        <div className="enterprise-card p-6 space-y-3">
          <div className="w-10 h-10 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent">
            <Sparkles size={20} />
          </div>
          <h3 className="text-sm font-bold text-ultrion-text-primary">AI settings</h3>
          <p className="text-xs text-ultrion-text-secondary leading-relaxed">
            Model routing, OCR languages, and semantic index refresh windows. RAG corpora and embedding providers will
            plug in here.
          </p>
        </div>

        <div className="enterprise-card p-6 space-y-3">
          <div className="w-10 h-10 rounded-xl bg-ultrion-bg border border-ultrion-border flex items-center justify-center text-ultrion-accent">
            <SlidersHorizontal size={20} />
          </div>
          <h3 className="text-sm font-bold text-ultrion-text-primary">System configuration</h3>
          <p className="text-xs text-ultrion-text-secondary leading-relaxed">
            Session timeouts, MFA enforcement, IP allow lists, and export controls. Enterprise security baselines are
            enforced from this plane.
          </p>
        </div>
      </div>
    </div>
  );
}
