import React, { useState } from 'react';
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import Dashboard from './components/Dashboard';
import DocumentWorkspaceModal from './components/DocumentWorkspaceModal';
import LandingPage from './components/LandingPage';
import AuthPage from './components/AuthPage';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Database, 
  Search, 
  Workflow, 
  FileCheck, 
  Clock, 
  ShieldCheck, 
  MessageSquare,
  Sparkles,
  SearchCode,
  LayoutDashboard
} from 'lucide-react';

export default function App() {
  const [view, setView] = useState<'landing' | 'login' | 'signup' | 'dashboard'>('landing');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false);

  const handleAuthSuccess = () => {
    setView('dashboard');
  };

  if (view === 'landing') {
    return (
      <LandingPage 
        onGetStarted={() => setView('signup')} 
        onLogin={() => setView('login')} 
      />
    );
  }

  if (view === 'login' || view === 'signup') {
    return (
      <AuthPage 
        initialMode={view} 
        onBack={() => setView('landing')} 
        onSuccess={handleAuthSuccess} 
      />
    );
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard />;
      case 'repository':
        return (
          <div className="p-8 flex flex-col h-full overflow-y-auto">
             <div className="flex items-center justify-between mb-8">
                <div>
                   <h2 className="text-3xl font-semibold tracking-tight">Document Repository</h2>
                   <p className="text-ultrion-text-secondary mt-1">Centralized AI-powered document intelligence workspace.</p>
                </div>
                <button 
                  onClick={() => setIsWorkspaceOpen(true)}
                  className="px-6 py-2.5 bg-ultrion-navy text-white rounded-2xl font-bold text-sm shadow-lg hover:shadow-ultrion-accent/20 transition-all flex items-center gap-2"
                >
                   <Database size={18} />
                   <span>Add Document</span>
                </button>
             </div>
             <div className="enterprise-card h-[600px] flex items-center justify-center bg-white/50 border-dashed">
                <div className="text-center space-y-4">
                   <div className="w-16 h-16 bg-ultrion-bg rounded-2xl flex items-center justify-center text-ultrion-text-muted mx-auto border border-ultrion-border">
                      <SearchCode size={24} />
                   </div>
                   <div>
                      <p className="text-sm font-bold text-ultrion-text-primary">No Documents Filtered</p>
                      <p className="text-xs text-ultrion-text-muted mt-1">Adjust your filters to see AI-indexed repository assets.</p>
                   </div>
                   <button className="px-4 py-2 bg-white border border-ultrion-border rounded-xl text-xs font-bold text-ultrion-text-muted hover:text-ultrion-accent transition-colors">
                      Reset All Filters
                   </button>
                </div>
             </div>
          </div>
        );
      case 'copilot':
        return (
          <div className="p-8 h-full flex flex-col">
             <div className="flex-1 flex flex-col items-center justify-center space-y-8">
                <div className="w-24 h-24 bg-ultrion-accent/10 rounded-3xl flex items-center justify-center text-ultrion-accent relative">
                   <Sparkles size={48} className="fill-current" />
                   <div className="absolute -inset-1 bg-ultrion-accent/20 blur-xl rounded-3xl -z-10 animate-pulse" />
                </div>
                <div className="text-center max-w-lg space-y-2">
                   <h2 className="text-2xl font-bold">Ask AI Anything</h2>
                   <p className="text-ultrion-text-secondary text-sm leading-relaxed">
                      "Show all vendor agreements mentioning auto-renewal" or "Find invoices with payment delays in Q2". Our RAG engine scans 1.2M docs in 200ms.
                   </p>
                </div>
                <div className="w-full max-w-2xl relative">
                   <input 
                     type="text" 
                     placeholder="How can I help you with Document Ops today?" 
                     className="w-full h-16 bg-white border border-ultrion-border rounded-2xl pl-6 pr-16 text-sm shadow-xl focus:outline-none focus:ring-4 focus:ring-ultrion-accent/5 focus:border-ultrion-accent"
                   />
                   <button className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-ultrion-navy text-white rounded-xl flex items-center justify-center hover:bg-ultrion-accent shadow-sm transition-all focus:scale-95">
                      <Sparkles size={18} />
                   </button>
                </div>
             </div>
          </div>
        );
      default:
        return (
          <div className="flex-1 flex flex-col items-center justify-center h-full p-20 text-center">
            <LayoutDashboard size={64} className="text-ultrion-text-muted/20 mb-6" />
            <h3 className="text-2xl font-bold text-ultrion-text-primary capitalize">{activeTab.replace('-', ' ')}</h3>
            <p className="text-ultrion-text-muted mt-2 max-w-md">This enterprise module is currently being indexed by the AI core. Please check back shortly for full operational capability.</p>
            <button 
              onClick={() => setActiveTab('dashboard')}
              className="mt-8 px-6 py-2 bg-ultrion-navy text-white rounded-xl text-sm font-bold shadow-lg"
            >
              Return to Intelligence Hub
            </button>
          </div>
        );
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-ultrion-bg">
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
      
      <div className="flex-1 flex flex-col overflow-hidden">
        <Navbar onLogout={() => setView('landing')} />
        
        <main className="flex-1 overflow-y-auto relative contents-scroll">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="h-full"
            >
              {renderContent()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <DocumentWorkspaceModal 
        isOpen={isWorkspaceOpen} 
        onClose={() => setIsWorkspaceOpen(false)} 
      />

      {/* Background Pulse Pattern */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden">
         <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-ultrion-accent/5 blur-[120px] rounded-full" />
         <div className="absolute bottom-[-10%] right-[-10%] w-[30%] h-[30%] bg-sky-500/5 blur-[100px] rounded-full" />
      </div>
    </div>
  );
}
