import { FormEvent, useEffect, useState } from 'react';
import { ArrowRight, KeyRound, Network, Sparkles, X } from 'lucide-react';
import { apiRequest, setSessionTokens } from '@/lib/api';
import { useModalBehavior } from '@/lib/useModalBehavior';
import type { SkillField, UserProfile } from '@/types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'signup' | 'forgot';
  fields: SkillField[];
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

const DEMO_PERSONAS = [
  {
    email: 'alex@demo.skillhive.dev',
    label: 'Alex Rivera [DEMO]',
    hint: 'Network Defense → learning Applied Crypto',
    tone: 'peach',
  },
  {
    email: 'elena@demo.skillhive.dev',
    label: 'Dr. Elena Rostova [DEMO]',
    hint: 'Applied Crypto → learning Network Defense',
    tone: 'lavender',
  },
  {
    email: 'kenji@demo.skillhive.dev',
    label: 'Kenji Takahashi [DEMO]',
    hint: 'MLOps vLLM → learning AI Safety Evals',
    tone: 'sky',
  },
  {
    email: 'maya@demo.skillhive.dev',
    label: 'Maya Chen [DEMO]',
    hint: 'AppSec & Identity → learning AI Evals',
    tone: 'coral',
  },
];

export function AuthModal({
  open,
  initialMode = 'login',
  fields,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [headline, setHeadline] = useState('');
  const [primaryFieldId, setPrimaryFieldId] = useState(fields[0]?.id || 'field-cybersecurity');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devResetHint, setDevResetHint] = useState('');
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useModalBehavior(open, onClose);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
      setInfoMessage('');
    }
  }, [open, initialMode]);

  if (!open) return null;

  const handleLogin = async (loginEmail: string, loginPassword: string) => {
    setError('');
    setInfoMessage('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: UserProfile;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setSessionTokens(res.accessToken, res.refreshToken);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    if (mode === 'login') {
      await handleLogin(email, password);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const res = await apiRequest<{
          accessToken: string;
          refreshToken: string;
          user: UserProfile;
        }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            displayName,
            headline,
            primaryFieldId: primaryFieldId || undefined,
          }),
        });
        setSessionTokens(res.accessToken, res.refreshToken);
        onAuthenticated(res.user);
      } else if (mode === 'forgot') {
        const res = await apiRequest<{ message: string; devResetToken?: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          },
        );
        setInfoMessage(res.message);
        if (res.devResetToken) {
          setDevResetHint(res.devResetToken);
          setResetToken(res.devResetToken);
        }
        setMode('reset');
      } else if (mode === 'reset') {
        const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword }),
        });
        setInfoMessage(res.message);
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="SkillHive Authentication"
    >
      <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[28px] border border-line bg-cream p-6 shadow-[0_24px_70px_rgba(38,38,34,.24)] sm:p-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authentication modal"
          className="absolute right-5 top-5 grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-muted transition-colors hover:text-ink"
        >
          <X size={17} />
        </button>

        <div className="mb-6 flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-ink text-cream">
            <Network size={18} />
          </span>
          <span className="font-display text-xl font-bold tracking-tight">
            SkillHive<span className="text-coral">.</span>
          </span>
        </div>

        <div className="mb-6 flex gap-2 rounded-full border border-line bg-white p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`flex-1 rounded-full py-2 text-xs font-bold transition-colors ${
              mode === 'login' ? 'bg-ink text-cream' : 'text-muted hover:text-ink'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
            }}
            className={`flex-1 rounded-full py-2 text-xs font-bold transition-colors ${
              mode === 'signup' ? 'bg-ink text-cream' : 'text-muted hover:text-ink'
            }`}
          >
            Create account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('forgot');
              setError('');
            }}
            className={`flex-1 rounded-full py-2 text-xs font-bold transition-colors ${
              mode === 'forgot' || mode === 'reset'
                ? 'bg-ink text-cream'
                : 'text-muted hover:text-ink'
            }`}
          >
            Reset password
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border border-coral/30 bg-coral/10 px-4 py-3 text-xs font-semibold text-coral">
            {error}
          </div>
        )}
        {infoMessage && (
          <div className="mb-4 rounded-2xl border border-lime-dark/25 bg-lime/40 px-4 py-3 text-xs font-semibold text-ink">
            {infoMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-muted">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Jordan Lee"
                  className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-ink focus:ring-4 focus:ring-ink/5"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-muted">
                    Primary field
                  </label>
                  <select
                    value={primaryFieldId}
                    onChange={(e) => setPrimaryFieldId(e.target.value)}
                    className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-ink"
                  >
                    {fields.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-muted">
                    Headline
                  </label>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="e.g. AppSec learning AI evals"
                    className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-ink focus:ring-4 focus:ring-ink/5"
                  />
                </div>
              </div>
            </>
          )}

          {(mode === 'login' || mode === 'signup' || mode === 'forgot') && (
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-muted">
                Email address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-ink focus:ring-4 focus:ring-ink/5"
              />
            </div>
          )}

          {(mode === 'login' || mode === 'signup') && (
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-muted">
                Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-ink focus:ring-4 focus:ring-ink/5"
              />
            </div>
          )}

          {mode === 'reset' && (
            <>
              {devResetHint && (
                <div className="rounded-2xl border border-line bg-white p-3 text-xs text-muted">
                  <span className="font-bold text-ink">Dev/Demo Reset Token:</span>{' '}
                  <code className="break-all font-mono text-[11px]">{devResetHint}</code>
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-muted">
                  Reset token
                </label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-ink"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-[0.12em] text-muted">
                  New password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-sm outline-none focus:border-ink"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-coral px-6 py-3.5 text-sm font-bold text-white shadow-[0_4px_0_#cc553f] transition-all hover:-translate-y-0.5 disabled:opacity-60"
          >
            {submitting
              ? 'Please wait…'
              : mode === 'login'
                ? 'Enter SkillHive'
                : mode === 'signup'
                  ? 'Join & pick your skills'
                  : mode === 'forgot'
                    ? 'Issue reset token'
                    : 'Set new password'}
            {!submitting && <ArrowRight className="ml-1.5 inline" size={15} />}
          </button>
        </form>

        <div className="mt-7 border-t border-line pt-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-muted">
              <Sparkles size={13} className="text-coral" /> 1-Click Demo Accounts
            </span>
            <span className="rounded-full bg-lime px-2.5 py-0.5 text-[10px] font-bold text-ink">
              Seeded Demo Data
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {DEMO_PERSONAS.map((persona) => (
              <button
                key={persona.email}
                type="button"
                disabled={submitting}
                onClick={() => handleLogin(persona.email, 'DemoPassword123!')}
                className="flex items-start gap-2.5 rounded-2xl border border-line bg-white p-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-card"
              >
                <KeyRound size={14} className="mt-0.5 shrink-0 text-coral" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-ink">{persona.label}</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">{persona.hint}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
