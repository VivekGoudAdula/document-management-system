import React, { useState } from 'react';
import { Search, Sparkles } from 'lucide-react';

export default function EmployeeAiSearchPage() {
  const [q, setQ] = useState('');

  return (
    <div className="p-8 space-y-8 max-w-4xl">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary">AI search</h2>
        <p className="text-sm text-ultrion-text-secondary mt-1">
          Semantic discovery across procurement workspaces you are assigned to. Architecture is RAG-ready: embeddings
          and chunk retrieval will plug into this surface without changing navigation.
        </p>
      </div>

      <div className="enterprise-card p-6 space-y-4">
        <div className="flex items-center gap-2 text-ultrion-accent">
          <Sparkles size={18} />
          <span className="text-xs font-bold uppercase tracking-widest">Natural language</span>
        </div>
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={18} />
          <textarea
            value={q}
            onChange={(e) => setQ(e.target.value)}
            rows={4}
            placeholder="Ask a question about PO numbers, vendors, weighbridge slips, or compliance flags…"
            className="w-full rounded-xl border border-ultrion-border bg-ultrion-bg pl-12 pr-4 py-3 text-sm outline-none focus:border-ultrion-accent resize-y min-h-[120px]"
          />
        </div>
        <button
          type="button"
          className="px-6 py-2.5 rounded-xl text-xs font-bold bg-ultrion-navy text-white hover:bg-ultrion-accent transition-colors"
        >
          Run search (preview)
        </button>
        <p className="text-[11px] text-ultrion-text-muted">
          Retrieval and generation are not executed in this preview build; the route and layout are production-ready for
          your RAG pipeline.
        </p>
      </div>
    </div>
  );
}
