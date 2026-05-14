import React, { useEffect, useState } from 'react';
import { Hexagon, Mail, Lock, ArrowRight, ShieldCheck, Eye, EyeOff, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { useLogin } from '../hooks/useAuth';
import type { AuthUser } from '../services/authService';

const REMEMBER_KEY = 'ultrion_login_email';

interface LoginPageProps {
  onBack: () => void;
  onSuccess: (user: AuthUser) => void;
}

export default function LoginPage({ onBack, onSuccess }: LoginPageProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_KEY);
      if (saved) setEmail(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const loginMutation = useLogin({
    onSuccess: (data) => {
      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, email.trim());
        else localStorage.removeItem(REMEMBER_KEY);
      } catch {
        /* ignore */
      }
      onSuccess(data.user);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    loginMutation.mutate({ email: email.trim(), password });
  };

  return (
    <div className="min-h-screen bg-ultrion-bg flex overflow-hidden font-sans">
      <div className="hidden lg:flex flex-col justify-between w-[36%] max-w-md bg-ultrion-navy p-12 text-white border-r border-white/10">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="text-[11px] font-bold tracking-widest uppercase text-white/50 hover:text-white transition-colors"
          >
            ← Back
          </button>
          <div className="mt-14 space-y-5">
            <div className="w-14 h-14 bg-ultrion-accent/15 border border-white/10 rounded-2xl flex items-center justify-center">
              <Hexagon size={28} className="text-white fill-white" />
            </div>
            <h1 className="text-3xl font-semibold tracking-tight leading-tight">Ultrion DMS</h1>
            <p className="text-white/55 text-sm leading-relaxed">
              Enterprise AI document operations for procurement, compliance, and controlled internal access.
            </p>
          </div>
        </div>

        <div className="border border-white/10 rounded-2xl p-5 bg-white/[0.03]">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck size={18} className="text-ultrion-accent" />
            <span className="text-xs font-bold tracking-tight">Controlled access</span>
          </div>
          <p className="text-[11px] text-white/45 leading-relaxed">
            Accounts are issued by your administrator. Self-registration is disabled. All access is audited.
          </p>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-8 bg-white">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md space-y-8"
        >
          <div>
            <p className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-[0.2em]">
              Secure sign-in
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-ultrion-text-primary mt-2">
              Welcome back to Ultrion DMS
            </h2>
            <p className="text-sm text-ultrion-text-secondary mt-2">
              Enterprise AI Document Operations Platform
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest pl-0.5">
                Work email
              </label>
              <div className="relative group">
                <Mail
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ultrion-text-muted group-focus-within:text-ultrion-accent transition-colors"
                />
                <input
                  required
                  type="email"
                  autoComplete="username"
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={loginMutation.isPending}
                  className="w-full h-11 bg-ultrion-bg border border-ultrion-border rounded-xl pl-11 pr-3 text-sm outline-none focus:border-ultrion-accent transition-colors disabled:opacity-60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-0.5">
                <label className="text-[10px] font-bold text-ultrion-text-muted uppercase tracking-widest">
                  Password
                </label>
                <button
                  type="button"
                  className="text-[10px] font-bold text-ultrion-text-muted hover:text-ultrion-accent uppercase tracking-widest"
                  onClick={() =>
                    toast.message('Password resets are coordinated by your Ultrion administrator.', {
                      description: 'Administrators can reset employee passwords from Admin → Users.',
                    })
                  }
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative group">
                <Lock
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ultrion-text-muted group-focus-within:text-ultrion-accent transition-colors"
                />
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loginMutation.isPending}
                  className="w-full h-11 bg-ultrion-bg border border-ultrion-border rounded-xl pl-11 pr-11 text-sm outline-none focus:border-ultrion-accent transition-colors disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ultrion-text-muted hover:text-ultrion-text-primary transition-colors"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-ultrion-text-secondary select-none cursor-pointer">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="rounded border-ultrion-border"
              />
              Remember me on this device
            </label>

            {formError && (
              <div className="text-xs font-semibold text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginMutation.isPending}
              className="w-full h-12 bg-ultrion-navy text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 hover:bg-ultrion-accent transition-colors disabled:opacity-60"
            >
              {loginMutation.isPending ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Authenticating…
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>

          <p className="text-[11px] text-ultrion-text-muted text-center leading-relaxed">
            Need an account? Contact your organization administrator. Ultrion DMS does not allow public
            registration.
          </p>
        </motion.div>
      </div>
    </div>
  );
}
