import React, { useState } from 'react';
import { 
  Hexagon, 
  Mail, 
  Lock, 
  ArrowRight, 
  Github, 
  Chrome, 
  ShieldCheck, 
  ChevronLeft,
  Eye,
  EyeOff
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface AuthPageProps {
  initialMode: 'login' | 'signup';
  onBack: () => void;
  onSuccess: () => void;
}

export default function AuthPage({ initialMode, onBack, onSuccess }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Simulate auth
    onSuccess();
  };

  return (
    <div className="min-h-screen bg-ultrion-bg flex overflow-hidden font-sans">
      {/* Left Decoration - Operational Look */}
      <div className="hidden lg:flex flex-col justify-between w-1/3 bg-ultrion-navy p-12 text-white relative">
         <div className="z-10">
            <button 
              onClick={onBack}
              className="flex items-center gap-2 text-white/40 hover:text-white transition-colors mb-20 group"
            >
               <ChevronLeft size={20} className="group-hover:-translate-x-1 transition-transform" />
               <span className="text-sm font-bold tracking-widest uppercase">Back to Hub</span>
            </button>
            <div className="space-y-6">
                <div className="w-16 h-16 bg-ultrion-accent rounded-3xl flex items-center justify-center shadow-[0_0_40px_rgba(53,99,255,0.4)]">
                   <Hexagon size={32} fill="white" />
                </div>
                <h1 className="text-4xl font-bold tracking-tight">The AI Document Operating System.</h1>
                <p className="text-white/50 text-lg leading-relaxed max-w-sm">
                   Accelerate document lifecycles with enterprise-grade intelligence, zero-latency search, and absolute compliance.
                </p>
            </div>
         </div>

         <div className="z-10 bg-white/5 border border-white/10 rounded-2xl p-6 backdrop-blur-md">
            <div className="flex items-center gap-3 mb-4">
               <ShieldCheck size={24} className="text-ultrion-accent" />
               <span className="text-sm font-bold tracking-tight">Enterprise Security Suite</span>
            </div>
            <div className="space-y-3">
               {[
                 'SSO / SAML 2.0 Ready',
                 'AES-256 Data Encryption',
                 'Strict PII Masking',
                 'Global Audit Logging'
               ].map((item, i) => (
                 <div key={i} className="flex items-center gap-2 text-[11px] font-bold text-white/40 uppercase tracking-wider">
                    <div className="w-1 h-1 bg-ultrion-accent rounded-full" />
                    {item}
                 </div>
               ))}
            </div>
         </div>

         {/* Background Pulse */}
         <div className="absolute top-0 right-0 w-full h-full pointer-events-none opacity-20">
            <div className="absolute top-[20%] right-[-10%] w-[80%] h-[80%] bg-ultrion-accent/30 blur-[120px] rounded-full" />
         </div>
      </div>

      {/* Right Content - Auth Forms */}
      <div className="flex-1 flex items-center justify-center p-6 bg-white relative">
         <div className="absolute top-8 right-8">
            <div className="flex items-center gap-3">
               <span className="text-xs text-ultrion-text-muted font-bold font-mono">STATUS: SYSTEMS OPERATIONAL</span>
               <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            </div>
         </div>

         <motion.div 
           initial={{ opacity: 0, y: 20 }}
           animate={{ opacity: 1, y: 0 }}
           className="w-full max-w-md space-y-8"
         >
            <div className="text-center md:text-left">
               <AnimatePresence mode="wait">
                  <motion.div
                    key={mode}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.2 }}
                  >
                     <h2 className="text-3xl font-bold tracking-tight text-ultrion-text-primary">
                        {mode === 'login' ? 'Welcome Back' : 'Create Enterprise Account'}
                     </h2>
                     <p className="text-ultrion-text-secondary mt-2">
                        {mode === 'login' 
                          ? 'Enter your credentials to access the intelligence hub.' 
                          : 'Join 2,400+ leading enterprises using Ultrion DMS.'}
                     </p>
                  </motion.div>
               </AnimatePresence>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
               {mode === 'signup' && (
                 <div className="space-y-1">
                    <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest pl-1">Full Name</label>
                    <div className="relative group">
                       <input 
                         required
                         type="text" 
                         placeholder="Sarah Chen"
                         className="w-full h-12 bg-ultrion-bg border border-ultrion-border rounded-xl pl-4 pr-4 transition-all focus:outline-none focus:ring-4 focus:ring-ultrion-accent/5 focus:border-ultrion-accent text-sm"
                       />
                    </div>
                 </div>
               )}

               <div className="space-y-1">
                  <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest pl-1">Work Email</label>
                  <div className="relative group">
                     <Mail size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-ultrion-text-muted group-focus-within:text-ultrion-accent transition-colors" />
                     <input 
                       required
                       type="email" 
                       placeholder="sarah@tesla.com"
                       className="w-full h-12 bg-ultrion-bg border border-ultrion-border rounded-xl pl-12 pr-4 transition-all focus:outline-none focus:ring-4 focus:ring-ultrion-accent/5 focus:border-ultrion-accent text-sm"
                     />
                  </div>
               </div>

               <div className="space-y-1">
                  <div className="flex items-center justify-between px-1">
                    <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">Password</label>
                    {mode === 'login' && <button type="button" className="text-[10px] font-bold text-ultrion-accent hover:underline uppercase tracking-widest">Forgot?</button>}
                  </div>
                  <div className="relative group">
                     <Lock size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-ultrion-text-muted group-focus-within:text-ultrion-accent transition-colors" />
                     <input 
                       required
                       type={showPassword ? "text" : "password"} 
                       placeholder="••••••••"
                       className="w-full h-12 bg-ultrion-bg border border-ultrion-border rounded-xl pl-12 pr-12 transition-all focus:outline-none focus:ring-4 focus:ring-ultrion-accent/5 focus:border-ultrion-accent text-sm"
                     />
                     <button 
                       type="button"
                       onClick={() => setShowPassword(!showPassword)}
                       className="absolute right-4 top-1/2 -translate-y-1/2 text-ultrion-text-muted hover:text-ultrion-text-primary transition-colors"
                     >
                       {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                     </button>
                  </div>
               </div>

               <button 
                 type="submit"
                 className="w-full h-14 bg-ultrion-navy text-white rounded-2xl font-bold flex items-center justify-center gap-3 shadow-xl hover:bg-ultrion-accent transition-all active:scale-[0.98] mt-6"
               >
                  <span>{mode === 'login' ? 'Access Intelligence' : 'Deploy Platform'}</span>
                  <ArrowRight size={20} />
               </button>
            </form>

            <div className="relative">
               <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-ultrion-border"></div></div>
               <div className="relative flex justify-center text-[10px] uppercase tracking-widest font-black text-ultrion-text-muted">
                  <span className="px-3 bg-white">Enterprise Connectors</span>
               </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
               <button className="h-12 border border-ultrion-border rounded-xl flex items-center justify-center gap-2 hover:bg-ultrion-bg transition-colors">
                  <Chrome size={18} className="text-sky-500" />
                  <span className="text-xs font-bold">Google Workspace</span>
               </button>
               <button className="h-12 border border-ultrion-border rounded-xl flex items-center justify-center gap-2 hover:bg-ultrion-bg transition-colors">
                  <Github size={18} />
                  <span className="text-xs font-bold">GitHub Ent</span>
               </button>
            </div>

            <div className="text-center pt-4">
               <button 
                 onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
                 className="text-xs font-bold text-ultrion-text-muted hover:text-ultrion-accent transition-colors"
               >
                  {mode === 'login' ? "Don't have a secure account? Request access" : "Already registered? Sign in to your workspace"}
               </button>
            </div>
         </motion.div>
      </div>
    </div>
  );
}
