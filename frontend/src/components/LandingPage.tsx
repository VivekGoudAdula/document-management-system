import React from 'react';
import { 
  Hexagon, 
  ArrowRight, 
  ShieldCheck, 
  Zap, 
  BrainCircuit, 
  Globe, 
  Users, 
  Sparkles,
  Search,
  CheckCircle2
} from 'lucide-react';
import { motion } from 'motion/react';

interface LandingPageProps {
  onLogin: () => void;
}

export default function LandingPage({ onLogin }: LandingPageProps) {
  const fadeInUp = {
    initial: { opacity: 0, y: 20 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6 }
  };

  return (
    <div className="min-h-screen bg-white text-ultrion-text-primary overflow-x-hidden font-sans">
      {/* Header */}
      <header className="fixed top-0 w-full z-50 bg-white/80 backdrop-blur-md border-b border-ultrion-border">
        <div className="max-w-7xl mx-auto px-6 h-[72px] flex items-center justify-between">
          <a href="#" className="flex items-center gap-2.5 group">
            <div className="relative w-9 h-9 bg-ultrion-navy rounded-lg flex items-center justify-center overflow-hidden shadow-lg shadow-ultrion-navy/20 transition-transform group-hover:scale-105">
              <div className="absolute inset-0 bg-gradient-to-br from-white/5 via-transparent to-ultrion-accent/40" />
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="relative w-5 h-5"
                aria-hidden="true"
              >
                <path
                  d="M6 5V13C6 16.3137 8.68629 19 12 19C15.3137 19 18 16.3137 18 13V5"
                  stroke="white"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx="18" cy="5" r="2" fill="#3563FF" />
              </svg>
            </div>
            <span className="font-bold tracking-tight text-xl text-ultrion-text-primary">
              ULTRION<span className="text-ultrion-accent">.</span>
            </span>
          </a>
          
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-ultrion-text-secondary">
            <a href="#" className="hover:text-ultrion-accent transition-colors">Platform</a>
            <a href="#" className="hover:text-ultrion-accent transition-colors">Solutions</a>
            <a href="#" className="hover:text-ultrion-accent transition-colors">Compliance</a>
            <a href="#" className="hover:text-ultrion-accent transition-colors">Pricing</a>
          </nav>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onLogin}
              className="px-5 py-2.5 bg-ultrion-navy text-white text-sm font-bold rounded-xl hover:bg-ultrion-accent transition-colors"
            >
              Employee sign in
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="pt-32 pb-20 px-6 relative">
        <div className="max-w-7xl mx-auto text-center">
          <motion.div 
            {...fadeInUp}
            className="inline-flex items-center gap-2 px-3 py-1 bg-ultrion-bg border border-ultrion-border rounded-full text-[10px] font-black uppercase tracking-[0.2em] text-ultrion-accent mb-6"
          >
            <Sparkles size={12} className="fill-current" />
            Empowering Fortune 500 Legal Ops
          </motion.div>
          
          <motion.h1 
            {...fadeInUp}
            transition={{ delay: 0.1 }}
            className="text-5xl md:text-7xl font-bold tracking-tighter text-ultrion-text-primary mb-8 max-w-4xl mx-auto leading-[1.05]"
          >
            Automate your Document <span className="text-ultrion-accent">Intelligence</span> Lifecycle.
          </motion.h1>
          
          <motion.p 
            {...fadeInUp}
            transition={{ delay: 0.2 }}
            className="text-lg md:text-xl text-ultrion-text-secondary max-w-2xl mx-auto mb-10 leading-relaxed"
          >
            Ultrion DMS combines enterprise-grade storage with proprietary RAG engines to turn millions of static documents into real-time operational intelligence.
          </motion.p>
          
          <motion.div 
            {...fadeInUp}
            transition={{ delay: 0.3 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4"
          >
            <button
              type="button"
              onClick={onLogin}
              className="w-full sm:w-auto px-8 py-4 bg-ultrion-navy text-white rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-ultrion-accent transition-colors"
            >
              Sign in to workspace
              <ArrowRight size={20} />
            </button>
            <p className="w-full sm:w-auto px-4 py-3 text-sm text-ultrion-text-muted text-center sm:text-left">
              Access is provisioned by your administrator. Public registration is disabled.
            </p>
          </motion.div>

          {/* Feature Video/UI Preview Placeholder */}
          <motion.div 
            initial={{ opacity: 0, y: 100 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.8 }}
            className="mt-20 relative px-4"
          >
            <div className="max-w-5xl mx-auto bg-white rounded-[32px] shadow-[0_40px_80px_-20px_rgba(8,18,38,0.15)] border border-ultrion-border p-4 overflow-hidden">
               <div className="bg-ultrion-bg rounded-[20px] aspect-video flex items-center justify-center overflow-hidden border border-ultrion-border relative">
                  <img 
                    src="https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&q=80&w=2000" 
                    alt="Platform Dashboard" 
                    className="w-full h-full object-cover opacity-80"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-ultrion-navy/20 to-transparent" />
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 bg-white/20 backdrop-blur-md rounded-full flex items-center justify-center cursor-pointer hover:scale-110 transition-transform">
                     <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-ultrion-navy">
                        <Zap size={32} />
                     </div>
                  </div>
               </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Trust Section */}
      <section className="py-20 border-y border-ultrion-border bg-ultrion-bg/30">
        <div className="max-w-7xl mx-auto px-6 text-center">
          <p className="text-[10px] font-black text-ultrion-text-muted uppercase tracking-[0.3em] mb-12">
            Institutional scale trusted by industry leaders
          </p>
          <div className="flex flex-wrap justify-center gap-12 md:gap-24 opacity-30 grayscale hover:grayscale-0 transition-all">
            <span className="text-2xl font-bold tracking-tighter">TESLA CORE</span>
            <span className="text-2xl font-bold tracking-tighter">SPACE X OPS</span>
            <span className="text-2xl font-bold tracking-tighter">PALANTIR X</span>
            <span className="text-2xl font-bold tracking-tighter">LINEAR ENT</span>
            <span className="text-2xl font-bold tracking-tighter">RAMP OPS</span>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-24 px-6 max-w-7xl mx-auto">
        <div className="grid md:grid-cols-3 gap-12">
           {[
             { title: 'Semantic Intelligence', icon: BrainCircuit, desc: 'Not just keyword matching. Our AI understands legal terminology, financial context, and complex entities.' },
             { title: 'Operational Compliance', icon: ShieldCheck, desc: 'Automated retention policies and audit trails that satisfy the most rigorous SEC and GDPR requirements.' },
             { title: 'Infinite Scalability', icon: Globe, desc: 'Built on distributed cloud native architecture to handle millions of documents with sub-second latency.' }
           ].map((feature, i) => (
             <div key={i} className="space-y-4">
                <div className="w-12 h-12 bg-ultrion-accent/5 rounded-2xl flex items-center justify-center text-ultrion-accent">
                   <feature.icon size={24} />
                </div>
                <h3 className="text-xl font-bold">{feature.title}</h3>
                <p className="text-ultrion-text-secondary leading-relaxed">{feature.desc}</p>
             </div>
           ))}
        </div>
      </section>

      {/* ROI Section */}
      <section className="py-24 px-6 bg-ultrion-navy text-white relative overflow-hidden">
         <div className="max-w-7xl mx-auto grid md:grid-cols-2 gap-16 items-center">
            <div className="space-y-8">
               <h2 className="text-4xl md:text-5xl font-bold tracking-tight">The new standard for Enterprise Document Ops.</h2>
               <div className="grid grid-cols-2 gap-8">
                  <div>
                     <p className="text-4xl font-bold text-ultrion-accent">90%</p>
                     <p className="text-xs text-white/50 uppercase tracking-widest mt-2 font-bold">FASTER RETRIEVAL</p>
                  </div>
                  <div>
                     <p className="text-4xl font-bold text-ultrion-accent">1.2s</p>
                     <p className="text-xs text-white/50 uppercase tracking-widest mt-2 font-bold">AVG. SEARCH LATENCY</p>
                  </div>
                  <div>
                     <p className="text-4xl font-bold text-ultrion-accent">0%</p>
                     <p className="text-xs text-white/50 uppercase tracking-widest mt-2 font-bold">COMPLIANCE LEAKS</p>
                  </div>
                  <div>
                     <p className="text-4xl font-bold text-ultrion-accent">$12M</p>
                     <p className="text-xs text-white/50 uppercase tracking-widest mt-2 font-bold">AVG. ANNUAL SAVINGS</p>
                  </div>
               </div>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-[32px] p-8 space-y-6 backdrop-blur-sm">
               <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-ultrion-accent flex items-center justify-center"><CheckCircle2 size={24} /></div>
                  <p className="text-lg font-semibold">Ready for Global Enterprise</p>
               </div>
               <div className="space-y-3">
                  {['SOC2 Type II Certified', 'Full API Access (Rest/GraphQL)', 'Proprietary RAG Privacy Model', 'Dedicated Success Engineer'].map((check, i) => (
                    <div key={i} className="flex items-center gap-3 text-white/60">
                       <CheckCircle2 size={16} className="text-ultrion-accent" />
                       <span className="text-sm">{check}</span>
                    </div>
                  ))}
               </div>
               <button
                 type="button"
                 onClick={onLogin}
                 className="w-full py-4 bg-white text-ultrion-navy rounded-2xl font-bold hover:bg-ultrion-accent hover:text-white transition-colors"
               >
                  Go to secure sign-in
               </button>
            </div>
         </div>
      </section>

      {/* Footer */}
      <footer className="py-12 border-t border-ultrion-border">
         <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between items-center gap-8">
            <div className="flex items-center gap-3">
               <div className="w-8 h-8 bg-ultrion-navy rounded-lg flex items-center justify-center text-white">
                  <Hexagon size={16} fill="white" />
               </div>
               <span className="font-bold">ULTRION DMS</span>
            </div>
            <div className="flex gap-8 text-xs font-bold text-ultrion-text-muted uppercase tracking-widest">
               <a href="#" className="hover:text-ultrion-text-primary transition-colors">Privacy</a>
               <a href="#" className="hover:text-ultrion-text-primary transition-colors">Security</a>
               <a href="#" className="hover:text-ultrion-text-primary transition-colors">SLA</a>
               <a href="#" className="hover:text-ultrion-text-primary transition-colors">Twitter</a>
            </div>
            <p className="text-xs text-ultrion-text-muted">© 2026 Ultrion AI Corporation. All rights reserved.</p>
         </div>
      </footer>
    </div>
  );
}
