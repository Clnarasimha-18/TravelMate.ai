import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail, User, X } from 'lucide-react';
import { useAppState } from './AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import {
  sanitizeRedirectPath,
  validateLoginForm,
  validateSignUpForm,
} from './authGate';

export function AuthModal() {
  const navigate = useNavigate();
  const { tx, td } = useLanguage();
  const {
    user,
    authLoading,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    authModalOpen,
    authModalMode,
    authModalReason,
    authModalRedirectTo,
    openAuthModal,
    closeAuthModal,
  } = useAppState();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [forgotMode, setForgotMode] = useState(false);
  const [resetSentMessage, setResetSentMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!authModalOpen) {
      setLocalError(null);
      setForgotMode(false);
      setResetSentMessage(null);
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    }
  }, [authModalOpen]);

  useEffect(() => {
    setLocalError(null);
    setResetSentMessage(null);
    clearAuthError();
  }, [authModalMode, forgotMode, clearAuthError]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [authModalOpen, closeAuthModal]);

  // If user becomes signed in while modal is open, close and redirect if requested.
  useEffect(() => {
    if (authModalOpen && user) {
      const target = authModalRedirectTo ? sanitizeRedirectPath(authModalRedirectTo) : null;
      closeAuthModal();
      if (target) {
        navigate(target, { replace: true });
      }
    }
  }, [authModalOpen, user, authModalRedirectTo, closeAuthModal, navigate]);

  if (!authModalOpen) return null;

  const isSignUp = !forgotMode && authModalMode === 'signup';
  const displayError = localError || authError;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setResetSentMessage(null);

    if (forgotMode) {
      const trimmed = email.trim();
      if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        setLocalError(td('Please enter a valid email address to reset your password.'));
        return;
      }
      const ok = await sendPasswordReset(trimmed);
      if (ok) {
        setResetSentMessage(td('Password reset link sent. Please check your email inbox.'));
      }
      return;
    }

    if (isSignUp) {
      const err = validateSignUpForm({ name, email, password, confirmPassword });
      if (err) {
        setLocalError(err);
        return;
      }
      const ok = await signUpWithEmail(name, email, password);
      if (ok) {
        const target = authModalRedirectTo ? sanitizeRedirectPath(authModalRedirectTo) : '/dashboard';
        closeAuthModal();
        navigate(target, { replace: true });
      }
      return;
    }

    const err = validateLoginForm({ email, password });
    if (err) {
      setLocalError(err);
      return;
    }
    const ok = await signInWithEmail(email, password);
    if (ok) {
      const target = authModalRedirectTo ? sanitizeRedirectPath(authModalRedirectTo) : '/dashboard';
      closeAuthModal();
      navigate(target, { replace: true });
    }
  };

  const handleGoogle = async () => {
    setLocalError(null);
    const ok = await signInWithGoogle();
    if (ok) {
      const target = authModalRedirectTo ? sanitizeRedirectPath(authModalRedirectTo) : '/dashboard';
      closeAuthModal();
      navigate(target, { replace: true });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1512]/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      data-testid="auth-modal"
      onClick={closeAuthModal}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-line bg-surface-muted px-6 py-5">
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label={td('Close authentication dialog')}
            className="absolute end-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-3.5">
            <img
              src="/logo.png"
              alt="TravelMate AI logo"
              className="h-16 w-16 shrink-0 rounded-2xl bg-[#071018] object-cover shadow-md ring-1 ring-line"
            />
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-text">
              TravelMate AI
            </p>
          </div>
          <h2
            id="auth-modal-title"
            className="mt-1 font-display text-2xl font-semibold tracking-tight text-ink"
          >
            {forgotMode
              ? tx('forgotPassword')
              : isSignUp
                ? tx('createAccount')
                : tx('welcomeBack')}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            {authModalReason
              ? td(authModalReason)
              : forgotMode
                ? td('Enter your email and we will send you a password reset link.')
                : isSignUp
                  ? td('Sign up to unlock full destination discovery, live weather, AI planning, and saved journeys.')
                  : td('Log in to access destinations, live weather, interactive maps, and your saved trips.')}
          </p>
        </div>

        <div className="px-6 py-5">
          {!forgotMode && (
            <div className="mb-5 grid grid-cols-2 rounded-lg border border-line bg-surface-muted p-1">
              <button
                type="button"
                onClick={() => openAuthModal('login', { reason: authModalReason ?? undefined, redirectTo: authModalRedirectTo ?? undefined })}
                data-testid="auth-tab-login"
                className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                  !isSignUp
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tx('logIn')}
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('signup', { reason: authModalReason ?? undefined, redirectTo: authModalRedirectTo ?? undefined })}
                data-testid="auth-tab-signup"
                className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                  isSignUp
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tx('signUp')}
              </button>
            </div>
          )}

          {displayError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-300/70 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-500/40 dark:bg-red-950/50 dark:text-red-200"
            >
              {td(displayError)}
            </div>
          )}

          {resetSentMessage && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-emerald-300/70 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              {resetSentMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {isSignUp && (
              <div>
                <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-ink-muted">
                  {tx('fullName')}
                </label>
                <div className="relative flex items-center">
                  <User className="pointer-events-none absolute start-3 h-4 w-4 text-ink-subtle" />
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={td('Your full name')}
                    className="h-10 w-full rounded-lg border border-line bg-surface pe-3 ps-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-ink-muted">
                {tx('emailAddress')}
              </label>
              <div className="relative flex items-center">
                <Mail className="pointer-events-none absolute start-3 h-4 w-4 text-ink-subtle" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-10 w-full rounded-lg border border-line bg-surface pe-3 ps-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {!forgotMode && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="auth-password" className="text-xs font-medium text-ink-muted">
                    {tx('password')}
                  </label>
                  {!isSignUp && (
                    <button
                      type="button"
                      onClick={() => setForgotMode(true)}
                      className="text-[11px] font-medium text-accent-text hover:underline"
                    >
                      {tx('forgotPassword')}
                    </button>
                  )}
                </div>
                <div className="relative flex items-center">
                  <Lock className="pointer-events-none absolute start-3 h-4 w-4 text-ink-subtle" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSignUp ? td('At least 6 characters') : td('Enter your password')}
                    className="h-10 w-full rounded-lg border border-line bg-surface pe-10 ps-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? td('Hide password') : td('Show password')}
                    className="absolute end-2.5 inline-flex h-6 w-6 items-center justify-center rounded text-ink-subtle hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {isSignUp && (
              <div>
                <label htmlFor="auth-confirm" className="mb-1 block text-xs font-medium text-ink-muted">
                  {tx('confirmPassword')}
                </label>
                <div className="relative flex items-center">
                  <Lock className="pointer-events-none absolute start-3 h-4 w-4 text-ink-subtle" />
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={td('Re-enter your password')}
                    className="h-10 w-full rounded-lg border border-line bg-surface pe-3 ps-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading}
              data-testid="auth-submit-btn"
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {authLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {forgotMode
                  ? tx('sendResetLink')
                  : isSignUp
                    ? tx('createAccount')
                    : tx('logIn')}
              </span>
            </button>
          </form>

          {forgotMode ? (
            <button
              type="button"
              onClick={() => setForgotMode(false)}
              className="mt-4 w-full text-center text-xs font-medium text-accent-text hover:underline"
            >
              {tx('backToLogin')}
            </button>
          ) : (
            <>
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-line" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
                  {td('or')}
                </span>
                <div className="h-px flex-1 bg-line" />
              </div>

              <button
                type="button"
                onClick={() => void handleGoogle()}
                disabled={authLoading}
                data-testid="auth-google-btn"
                className="flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-line bg-surface-muted px-4 text-xs font-semibold text-ink transition-colors hover:border-accent-text hover:text-accent-text disabled:opacity-60"
              >
                {authLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-accent-text" />
                ) : (
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white text-[10px] font-bold text-[#1B4332] ring-1 ring-line">
                    G
                  </span>
                )}
                <span>{authLoading ? td('Opening Google Sign-In…') : tx('continueWithGoogle')}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
