import React from 'react';
import { MOCK_REPORTS, MOCK_TRANSACTIONS } from '../constants';
import { 
  FileDown, 
  Sparkle, 
  ExternalLink, 
  Paperclip, 
  Trash2, 
  ArrowUpRight, 
  ArrowDownRight,
  Filter,
  MoreVertical,
  Activity
} from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';

export default function Dashboard() {
  return (
    <div className="p-8 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Hero Section */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-semibold text-ultrion-text-primary tracking-tight">Executive Intelligence Dashboard</h2>
          <p className="text-ultrion-text-secondary mt-1">AI-powered operational visibility across enterprise documents.</p>
        </div>
        <div className="flex items-center gap-3">
          <button className="flex items-center gap-2 px-4 py-2 bg-white border border-ultrion-border text-ultrion-text-primary rounded-xl text-sm font-semibold hover:bg-ultrion-bg transition-all">
            <FileDown size={18} className="text-ultrion-text-muted" />
            <span>Export Analytics</span>
          </button>
          <button className="flex items-center gap-2 px-4 py-2 bg-ultrion-navy text-white rounded-xl text-sm font-semibold hover:bg-ultrion-accent transition-all shadow-sm">
            <Sparkle size={18} className="fill-current" />
            <span>Generate AI Report</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {MOCK_REPORTS.map((report, idx) => {
          const isPositive = report.growth.includes('+');
          return (
            <motion.div 
              key={idx}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.1 }}
              className="enterprise-card p-6 group"
            >
              <div className="flex items-center justify-between mb-4">
                <div className="w-10 h-10 bg-ultrion-bg rounded-xl flex items-center justify-center text-ultrion-accent group-hover:bg-ultrion-accent group-hover:text-white transition-colors">
                  <Activity size={20} />
                </div>
                <div className={`flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full ${
                  isPositive ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
                }`}>
                  {isPositive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                  {report.growth}
                </div>
              </div>
              <p className="text-ultrion-text-muted text-xs font-bold uppercase tracking-wider mb-1">{report.label}</p>
              <h4 className="text-3xl font-bold text-ultrion-text-primary mb-1">{report.value}</h4>
              <p className="text-ultrion-text-muted text-[10px] font-medium">{report.sub}</p>
            </motion.div>
          );
        })}
      </div>

      {/* Transactions Table */}
      <div className="enterprise-card overflow-hidden">
        <div className="p-6 border-b border-ultrion-border flex items-center justify-between">
          <div className="flex items-center gap-3">
             <h3 className="text-lg font-bold">Recent Transactions</h3>
             <span className="px-2 py-0.5 bg-ultrion-bg border border-ultrion-border rounded-md text-[10px] font-bold text-ultrion-text-muted uppercase">Live Feed</span>
          </div>
          <button className="p-2 hover:bg-ultrion-bg rounded-lg transition-colors text-ultrion-text-muted">
            <Filter size={18} />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-ultrion-bg/50">
                <th className="table-header">Transaction ID</th>
                <th className="table-header">PO Number</th>
                <th className="table-header">WB Number</th>
                <th className="table-header">GRN Number</th>
                <th className="table-header">Invoice Number</th>
                <th className="table-header">Documents</th>
                <th className="table-header">Latest Activity</th>
                <th className="table-header text-right">Management</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_TRANSACTIONS.map((txn, idx) => (
                <motion.tr 
                  key={txn.id}
                  initial={{ opacity: 0 }}
                  whileInView={{ opacity: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: idx * 0.05 }}
                  className="group hover:bg-ultrion-accent/[0.02]"
                >
                  <td className="table-cell font-mono font-medium text-xs text-ultrion-accent">{txn.id}</td>
                  <td className="table-cell font-semibold">{txn.po}</td>
                  <td className="table-cell text-ultrion-text-secondary">{txn.wb}</td>
                  <td className="table-cell text-ultrion-text-secondary">{txn.grn}</td>
                  <td className="table-cell text-ultrion-text-secondary">{txn.invoice}</td>
                  <td className="table-cell">
                    <div className="flex items-center gap-2">
                       <span className="w-6 h-6 rounded-md bg-ultrion-bg flex items-center justify-center text-xs font-bold border border-ultrion-border">{txn.docs}</span>
                       <div className="flex -space-x-2">
                          {[1,2,3].slice(0, Math.min(3, txn.docs)).map(i => (
                            <div key={i} className="w-5 h-5 rounded-md bg-white border border-ultrion-border flex items-center justify-center shadow-sm">
                              <Sparkle size={8} className="text-ultrion-accent fill-current" />
                            </div>
                          ))}
                       </div>
                    </div>
                  </td>
                  <td className="table-cell">
                    <div className="flex items-center gap-2">
                      <div className={cn(
                        "w-2 h-2 rounded-full",
                        txn.status === 'Ready' && "bg-emerald-500",
                        txn.status === 'Processing' && "bg-amber-500",
                        txn.status === 'Attention' && "bg-red-500",
                        txn.status === 'Safe' && "bg-sky-500"
                      )} />
                      <span className="text-xs font-medium">{txn.activity}</span>
                    </div>
                  </td>
                  <td className="table-cell text-right">
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button className="p-2 text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5 rounded-lg transition-colors" title="Preview">
                        <ExternalLink size={16} />
                      </button>
                      <button className="p-2 text-ultrion-text-muted hover:text-ultrion-accent hover:bg-ultrion-accent/5 rounded-lg transition-colors" title="Attach">
                        <Paperclip size={16} />
                      </button>
                      <button className="p-2 text-ultrion-text-muted hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Delete">
                        <Trash2 size={16} />
                      </button>
                      <button className="p-2 text-ultrion-text-muted hover:bg-ultrion-bg rounded-lg transition-colors">
                        <MoreVertical size={16} />
                      </button>
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="p-4 bg-ultrion-bg/30 border-t border-ultrion-border flex items-center justify-center">
            <button className="text-xs font-bold text-ultrion-text-muted hover:text-ultrion-accent transition-colors uppercase tracking-widest">
              View All Operational Flow
            </button>
        </div>
      </div>
    </div>
  );
}
