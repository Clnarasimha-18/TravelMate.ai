import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAppState } from '../auth/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export function AdminLoginPage() {
  const {
    user,
    authReady,
    authLoading,
    authError,
    isAdmin,
    adminVerifying,
    signInWithEmail,
    signInWithGoogle,
    sendPasswordReset,
    resendVerificationEmail,
    signOutUser,
    clearAuthError,
  } = useAppState();
  const { td } = useLanguage();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [localError, setLocalError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (authReady && !adminVerifying && user && user.emailVerified && isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusMessage(null);
    clearAuthError();

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLocalError(td('Enter a valid administrator email address.'));
      return;
    }

    if (mode === 'reset') {
      const ok = await sendPasswordReset(cleanEmail);
      if (ok) {
        setStatusMessage(td('Password reset link sent. Check your inbox and spam folder.'));
      }
      return;
    }

    if (password.length < 6) {
      setLocalError(td('Enter your password (at least 6 characters).'));
      return;
    }

    const ok = await signInWithEmail(cleanEmail, password);
    if (ok) {
      navigate('/admin');
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setStatusMessage(null);
    clearAuthError();
    const ok = await signInWithGoogle();
    if (ok) {
      navigate('/admin');
    }
  };

  const handleResendVerification = async () => {
    const ok = await resendVerificationEmail();
    setStatusMessage(
      ok
        ? td('Verification email sent. Verify your email, then reload to continue.')
        : td('Unable to send verification email right now. Try again shortly.'),
    );
  };

  const displayError = localError ?? authError;

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-lg items-center px-4 py-12 sm:px-6">
      <div className="w-full rounded-2xl border border-line bg-surface p-7 shadow-sm sm:p-9">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-gold/40 bg-accent-soft text-accent-text">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
              {td('Administrator Portal')}
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
              {mode === 'reset' ? td('Reset Admin Password') : td('Admin Sign In')}
            </h1>
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          {mode === 'reset'
            ? td('Enter your authorized administrator email to receive a password reset link.')
            : td('Restricted to authorized TravelMate AI administrators. Public self-registration is disabled.')}
        </p>

        {/* Signed in but unverified */}
        {authReady && user && !user.emailVerified && (
          <div className="mt-6 rounded-xl border border-amber-300/70 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <Mail className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-2">
                <p className="font-semibold">{td('Email verification required')}</p>
                <p className="text-xs leading-relaxed">
                  {td('Administrator permissions require a verified email address.')} ({user.email})
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleResendVerification()}
                    className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                  >
                    {td('Resend verification email')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted"
                  >
                    {td('Sign out')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Verifying session with backend */}
        {authReady && user && user.emailVerified && adminVerifying && (
          <div className="mt-6 flex items-center gap-2.5 rounded-xl border border-line bg-surface-muted p-4 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-accent-text" />
            <span>{td('Verifying administrator authorization with server…')}</span>
          </div>
        )}

        {/* Signed in, verified, NOT an admin */}
        {authReady && user && user.emailVerified && !adminVerifying && !isAdmin && (
          <div className="mt-6 rounded-xl border border-rose-300/70 bg-rose-50 p-5 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">{td('Access Denied')}</p>
                <p className="mt-1 text-xs leading-relaxed">
                  {td('Your account')} <span className="font-medium">{user.email}</span>{' '}
                  {td('is not authorized as the website owner. Admin access is strictly enforced by server-side Firebase token verification and database security rules.')}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-800"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {td('Sign out & switch account')}
                  </button>
                  <Link
                    to="/"
                    className="rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                  >
                    {td('Return home')}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Standard admin login form (only when signed out) */}
        {(!user || !authReady) && (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            {displayError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-300/70 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{displayError}</span>
              </div>
            )}

            {statusMessage && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-emerald-300/70 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{statusMessage}</span>
              </div>
            )}

            <div>
              <label htmlFor="admin-email" className="mb-1.5 block text-xs font-medium text-ink-muted">
                {td('Administrator email')}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="w-full rounded-lg border border-line bg-canvas py-2.5 pr-3 pl-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {mode === 'login' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="admin-password" className="text-xs font-medium text-ink-muted">
                    {td('Password')}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setLocalError(null);
                      setStatusMessage(null);
                      clearAuthError();
                    }}
                    className="text-xs font-medium text-accent-text hover:underline"
                  >
                    {td('Forgot password?')}
                  </button>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={td('Enter your password')}
                    className="w-full rounded-lg border border-line bg-canvas py-2.5 pr-10 pl-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? td('Hide password') : td('Show password')}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-ink-subtle hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {authLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              <span>
                {authLoading
                  ? td('Signing in...')
                  : mode === 'reset'
                    ? td('Send password reset link')
                    : td('Sign in to Admin Dashboard')}
              </span>
            </button>

            {mode === 'reset' ? (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLocalError(null);
                  setStatusMessage(null);
                  clearAuthError();
                }}
                className="w-full text-center text-xs font-medium text-ink-muted hover:text-ink"
              >
                {td('Back to admin login')}
              </button>
            ) : (
              <>
                <div className="relative flex items-center py-1">
                  <div className="flex-1 border-t border-line" />
                  <span className="px-3 text-[11px] uppercase tracking-wider text-ink-subtle">
                    {td('or')}
                  </span>
                  <div className="flex-1 border-t border-line" />
                </div>

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleGoogleSignIn()}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface-muted px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-gold disabled:opacity-60"
                >
                  <ShieldCheck className="h-4 w-4 text-accent-text" />
                  <span>{td('Continue with Google (Admin account)')}</span>
                </button>
              </>
            )}
          </form>
        )}

        <div className="mt-6 border-t border-line pt-4 text-center">
          <Link to="/" className="text-xs font-medium text-ink-muted hover:text-ink">
            {td('Back to TravelMate AI Home')}
          </Link>
        </div>
      </div>
    </div>
  );
}
