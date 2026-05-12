import React, { useState } from 'react';
import { 
  X, 
  Maximize2, 
  Download, 
  ChevronLeft, 
  ChevronRight, 
  ZoomIn, 
  ZoomOut,
  FileText,
  Clock,
  ShieldAlert,
  Info,
  Layers,
  Sparkles,
  Search,
  Plus,
  FileCheck,
  Key,
  Activity,
  Trash2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';

interface DocumentWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function DocumentWorkspaceModal({ isOpen, onClose }: DocumentWorkspaceModalProps) {
  const [activeTab, setActiveTab] = useState<'details' | 'insights' | 'docs'>('insights');

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-ultrion-navy/80 backdrop-blur-sm flex items-center justify-center p-4 md:p-8"
      >
        <motion.div 
          initial={{ scale: 0.95, opacity: 0, y: 20 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 20 }}
          className="bg-white w-full h-full rounded-[24px] shadow-2xl flex flex-col overflow-hidden max-w-[1440px]"
        >
          {/* Header */}
          <header className="h-[64px] border-b border-ultrion-border flex items-center justify-between px-6 bg-white shrink-0">
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-ultrion-accent/10 rounded-lg flex items-center justify-center text-ultrion-accent">
                  <FileText size={18} />
                </div>
                <div>
                   <h2 className="text-sm font-bold text-ultrion-text-primary">INV-990-2024-Q3.pdf</h2>
                   <p className="text-[10px] text-ultrion-text-muted font-medium uppercase tracking-wider">v2.4 • Last changed 2h ago</p>
                </div>
              </div>

              <div className="flex items-center gap-1 bg-ultrion-bg p-1 rounded-lg">
                <button className="p-1.5 hover:bg-white rounded-md transition-all text-ultrion-text-muted hover:text-ultrion-accent">
                  <ChevronLeft size={16} />
                </button>
                <span className="text-[10px] font-bold px-2 text-ultrion-text-muted uppercase">Page 1 / 12</span>
                <button className="p-1.5 hover:bg-white rounded-md transition-all text-ultrion-text-muted hover:text-ultrion-accent">
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
               <div className="flex items-center gap-2 mr-4 border-r border-ultrion-border pr-6">
                  <button className="p-2 text-ultrion-text-muted hover:text-ultrion-accent transition-colors"><ZoomOut size={18} /></button>
                  <span className="text-xs font-bold text-ultrion-text-muted w-10 text-center">100%</span>
                  <button className="p-2 text-ultrion-text-muted hover:text-ultrion-accent transition-colors"><ZoomIn size={18} /></button>
               </div>
               <button className="p-2.5 text-ultrion-text-muted hover:bg-ultrion-bg rounded-xl transition-colors"><Download size={20} /></button>
               <button className="p-2.5 text-ultrion-text-muted hover:bg-ultrion-bg rounded-xl transition-colors"><Maximize2 size={20} /></button>
               <div className="w-[1px] h-6 bg-ultrion-border mx-1" />
               <button 
                 onClick={onClose}
                 className="p-2.5 text-ultrion-text-muted hover:bg-red-50 hover:text-red-500 rounded-xl transition-colors"
               >
                 <X size={20} />
               </button>
            </div>
          </header>

          <main className="flex-1 flex overflow-hidden">
            {/* Left Panel: Document Viewer */}
            <div className="flex-1 bg-slate-100 flex items-center justify-center overflow-auto p-12 relative group">
                <div className="w-[800px] h-[1100px] bg-white shadow-2xl rounded-sm border border-slate-200 relative">
                   {/* Mock Content */}
                   <div className="p-20 space-y-8 select-none">
                      <div className="flex justify-between items-start">
                         <div className="w-24 h-24 bg-slate-200 rounded-lg" />
                         <div className="text-right">
                            <div className="w-48 h-8 bg-slate-200 rounded ml-auto mb-2" />
                            <div className="w-32 h-4 bg-slate-100 rounded ml-auto" />
                         </div>
                      </div>
                      <div className="space-y-4">
                         <div className="w-full h-4 bg-slate-100 rounded" />
                         <div className="w-full h-4 bg-slate-100 rounded" />
                         <div className="w-2/3 h-4 bg-slate-100 rounded" />
                      </div>
                      <div className="grid grid-cols-4 gap-4 py-8 border-y border-slate-100">
                         <div className="h-10 bg-slate-50 rounded" />
                         <div className="h-10 bg-slate-50 rounded" />
                         <div className="h-10 bg-slate-50 rounded" />
                         <div className="h-10 bg-slate-200 rounded" />
                      </div>
                      <div className="space-y-4 pt-12">
                         <div className="w-full h-32 bg-slate-50 rounded-xl border border-dashed border-slate-200" />
                         <div className="w-1/2 h-8 bg-slate-200 rounded" />
                      </div>
                   </div>

                   {/* AI Highlight Markers */}
                   <motion.div 
                     initial={{ scale: 0 }}
                     animate={{ scale: 1 }}
                     className="absolute top-[280px] left-[150px] group/marker"
                   >
                     <div className="w-4 h-4 bg-ultrion-accent rounded-full border-2 border-white shadow-lg cursor-pointer" />
                     <div className="absolute left-6 top-1/2 -translate-y-1/2 w-max px-3 py-1.5 bg-ultrion-navy text-white text-[10px] font-bold rounded-lg opacity-0 group-hover/marker:opacity-100 transition-opacity">
                        LIABILITY CLAUSE DETECTED
                     </div>
                   </motion.div>

                   <motion.div 
                     initial={{ scale: 0 }}
                     animate={{ scale: 1 }}
                     transition={{ delay: 0.2 }}
                     className="absolute top-[420px] left-[600px] group/marker"
                   >
                     <div className="w-4 h-4 bg-amber-500 rounded-full border-2 border-white shadow-lg cursor-pointer" />
                     <div className="absolute left-6 top-1/2 -translate-y-1/2 w-max px-3 py-1.5 bg-ultrion-navy text-white text-[10px] font-bold rounded-lg opacity-0 group-hover/marker:opacity-100 transition-opacity">
                        VAT DISCREPANCY
                     </div>
                   </motion.div>
                </div>

                <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-ultrion-navy/90 text-white px-6 py-3 rounded-2xl backdrop-blur-md opacity-0 group-hover:opacity-100 transition-opacity">
                   <Sparkles size={16} className="text-ultrion-accent fill-current" />
                   <span className="text-xs font-semibold tracking-tight">AI is analyzing current page...</span>
                </div>
            </div>

            {/* Right Panel: Metadata & AI */}
            <div className="w-[380px] border-l border-ultrion-border flex flex-col bg-white shrink-0 shadow-[-10px_0_30px_rgba(0,0,0,0.02)]">
               {/* Controls */}
               <div className="p-4 border-b border-ultrion-border flex items-center gap-1">
                  <button 
                    onClick={() => setActiveTab('details')}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all",
                      activeTab === 'details' ? "bg-ultrion-bg text-ultrion-text-primary border border-ultrion-border" : "text-ultrion-text-muted hover:text-ultrion-text-primary"
                    )}
                  >
                    <Info size={14} /> Details
                  </button>
                  <button 
                    onClick={() => setActiveTab('insights')}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all",
                      activeTab === 'insights' ? "bg-ultrion-bg text-ultrion-text-primary border border-ultrion-border" : "text-ultrion-text-muted hover:text-ultrion-text-primary"
                    )}
                  >
                    <Sparkles size={14} /> AI Insights
                  </button>
                  <button 
                    onClick={() => setActiveTab('docs')}
                    className={cn(
                      "flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-all",
                      activeTab === 'docs' ? "bg-ultrion-bg text-ultrion-text-primary border border-ultrion-border" : "text-ultrion-text-muted hover:text-ultrion-text-primary"
                    )}
                  >
                    <Layers size={14} /> Explorer
                  </button>
               </div>

               <div className="flex-1 overflow-y-auto p-6 space-y-8">
                  {activeTab === 'details' && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                       <section>
                          <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">Transaction Identity</h4>
                          <div className="space-y-4">
                             {[
                               { label: 'TXN ID', value: 'TXN-90210-24', icon: Key },
                               { label: 'PO Ref', value: 'PO-7782-GLOBAL', icon: FileText },
                               { label: 'WB Ref', value: 'WB-9901-AIR', icon: Layers },
                               { label: 'Entity', value: 'Tesla Ops EMEA', icon: ShieldAlert },
                               { label: 'Owner', value: 'Sarah Chen', icon: Info },
                             ].map((item, i) => (
                               <div key={i} className="flex items-center justify-between group">
                                  <div className="flex items-center gap-2">
                                     <item.icon size={12} className="text-ultrion-text-muted" />
                                     <span className="text-xs text-ultrion-text-muted">{item.label}</span>
                                  </div>
                                  <span className="text-xs font-semibold text-ultrion-text-primary group-hover:text-ultrion-accent cursor-pointer">{item.value}</span>
                               </div>
                             ))}
                          </div>
                       </section>
                       <section>
                          <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">Timestamps</h4>
                          <div className="p-4 bg-ultrion-bg border border-ultrion-border rounded-xl space-y-3">
                             <div className="flex items-start gap-3">
                                <Clock size={14} className="text-ultrion-text-muted mt-0.5" />
                                <div>
                                   <p className="text-[10px] text-ultrion-text-muted font-bold uppercase tracking-wider">Created</p>
                                   <p className="text-xs font-semibold">May 12, 2026 • 09:30 AM</p>
                                </div>
                             </div>
                             <div className="flex items-start gap-3">
                                <Activity size={14} className="text-ultrion-text-muted mt-0.5" />
                                <div>
                                   <p className="text-[10px] text-ultrion-text-muted font-bold uppercase tracking-wider">Modified</p>
                                   <p className="text-xs font-semibold">2 hours ago (System)</p>
                                </div>
                             </div>
                          </div>
                       </section>
                    </div>
                  )}

                  {activeTab === 'insights' && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                       <section>
                          <div className="flex items-center justify-between mb-4">
                             <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Executive Summary</h4>
                             <span className="px-2 py-0.5 bg-ultrion-accent/10 text-ultrion-accent text-[9px] font-black uppercase rounded">High Confidence</span>
                          </div>
                          <div className="p-4 bg-ultrion-accent/5 border border-ultrion-accent/10 rounded-xl">
                             <p className="text-xs leading-relaxed text-ultrion-text-primary font-medium">
                                Invoice for Q3 cloud infrastructure services. Contains non-standard liability terms in Section 4. Total discrepancy of <span className="font-bold text-ultrion-accent">$1,240.50</span> identified vs original PO.
                             </p>
                          </div>
                       </section>

                       <section>
                          <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">Risk Vectors</h4>
                          <div className="space-y-3">
                             <div className="p-3 border border-red-100 bg-red-50/30 rounded-xl flex items-start gap-3">
                                <ShieldAlert size={16} className="text-red-500 mt-0.5" />
                                <div>
                                   <p className="text-xs font-bold text-red-900 leading-tight">Liability Cap Omission</p>
                                   <p className="text-[10px] text-red-700/70 mt-1 font-medium">Standard $5M cap is missing in this version.</p>
                                </div>
                             </div>
                             <div className="p-3 border border-amber-100 bg-amber-50/30 rounded-xl flex items-start gap-3">
                                <Sparkles size={16} className="text-amber-500 mt-0.5 fill-current" />
                                <div>
                                   <p className="text-xs font-bold text-amber-900 leading-tight">Entity Mismatch</p>
                                   <p className="text-[10px] text-amber-700/70 mt-1 font-medium">Vendor entity name differs from Master Agreement.</p>
                                </div>
                             </div>
                          </div>
                       </section>

                       <section>
                          <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">Extracted Actions</h4>
                          <div className="space-y-2">
                             {['Update PO Balance', 'Notify Legal Ops', 'Verify Tax ID'].map((action, i) => (
                               <div key={i} className="flex items-center gap-3 p-3 bg-white border border-ultrion-border rounded-xl group cursor-pointer hover:border-ultrion-accent transition-all">
                                  <div className="w-5 h-5 rounded border border-ultrion-border flex items-center justify-center text-transparent hover:text-ultrion-accent">
                                     <FileCheck size={12} className="fill-current" />
                                  </div>
                                  <span className="text-xs font-semibold text-ultrion-text-secondary group-hover:text-ultrion-text-primary">{action}</span>
                               </div>
                             ))}
                          </div>
                       </section>
                    </div>
                  )}

                  {activeTab === 'docs' && (
                    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                       <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted" size={14} />
                          <input type="text" placeholder="Search inside workspace..." className="w-full pl-9 pr-4 py-2 bg-ultrion-bg border border-ultrion-border rounded-lg text-[11px] outline-none focus:border-ultrion-accent transition-colors" />
                       </div>
                       <section>
                          <h4 className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest mb-4">Attached Documents (4)</h4>
                          <div className="space-y-3">
                             {[
                               { name: 'Original_PO.pdf', size: '1.2MB', date: 'May 10', safe: true },
                               { name: 'Vendor_Agreement.docx', size: '452KB', date: 'May 08', safe: true },
                               { name: 'Compliance_Report.pdf', size: '2.1MB', date: 'Today', safe: false },
                             ].map((file, i) => (
                               <div key={i} className="p-3 border border-ultrion-border rounded-xl hover:bg-ultrion-bg transition-all group flex items-center justify-between">
                                  <div className="flex items-center gap-3">
                                     <div className="w-8 h-8 rounded-lg bg-ultrion-bg flex items-center justify-center text-ultrion-text-muted group-hover:bg-white transition-colors">
                                        <FileText size={16} />
                                     </div>
                                     <div>
                                        <p className="text-xs font-bold text-ultrion-text-primary max-w-[150px] truncate">{file.name}</p>
                                        <p className="text-[10px] text-ultrion-text-muted font-medium uppercase tracking-wider">{file.size} • {file.date}</p>
                                     </div>
                                  </div>
                                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                     <button className="p-1.5 text-ultrion-text-muted hover:text-ultrion-accent rounded-md"><Download size={14} /></button>
                                     <button className="p-1.5 text-ultrion-text-muted hover:text-red-500 rounded-md"><Trash2 size={14} /></button>
                                  </div>
                               </div>
                             ))}
                          </div>
                       </section>
                    </div>
                  )}
               </div>

               <div className="p-6 border-t border-ultrion-border bg-ultrion-bg/50">
                  <button className="w-full py-4 bg-ultrion-navy text-white rounded-2xl flex items-center justify-center gap-3 text-sm font-bold shadow-soft hover:bg-ultrion-accent transition-all group active:scale-[0.98]">
                     <Plus size={20} />
                     <span>Add New Attachment</span>
                     <div className="ml-auto flex items-center gap-1 px-1.5 py-0.5 bg-white/10 rounded text-[9px] font-black uppercase">AI Ready</div>
                  </button>
               </div>
            </div>
          </main>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
