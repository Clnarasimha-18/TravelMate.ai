import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Loader2, Lock, X } from 'lucide-react';

interface BrandLogoTriggerProps {
  children: ReactNode;
  className?: string;
  title?: string;
  onSingleClick?: () => void;
}

const TRIPLE_CLICK_WINDOW_MS = 1500;

/**
 * Wraps the brand logo: a normal click navigates home ('/'),
 * while 3 quick clicks within 1.5s open a server-verified Admin Passkey modal.
 * Passing the passkey ONLY unlocks navigation to /admin/login —
 * real owner-only Firebase Authentication is still strictly enforced on /admin.
 */
export function BrandLogoTrigger({
  children,
  className = '',
  title,
  onSingleClick,
}: BrandLogoTriggerProps) {
  const navigate = useNavigate();
  const clicksRef = useRef<number[]>([]);
  const navTimerRef = useRef<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [passkey, setPasskey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClick = () => {
    const now = Date.now();
    const recent = clicksRef.current.filter((ts) => now - ts < TRIPLE_CLICK_WINDOW_MS);
    recent.push(now);
    clicksRef.current = recent;

    if (navTimerRef.current !== null) {
      window.clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }

    if (recent.length >= 3) {
      clicksRef.current = [];
      setError(null);
      setPasskey('');
      setModalOpen(true);
      return;
    }

    navTimerRef.current = window.setTimeout(() => {
      onSingleClick?.();
      navigate('/');
      navTimerRef.current = null;
    }, 280);
  };

  const closeModal = () => {
    if (submitting) return;
    setModalOpen(false);
    setPasskey('');
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = passkey.trim();
    if (!trimmed) {
      setError('Please enter the admin passkey.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const resp = await fetch('/api/admin/passkey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passkey: trimmed }),
      });
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!resp.ok || !data.ok) {
        setError(data.error || 'Incorrect passkey.');
        return;
      }
      setModalOpen(false);
      setPasskey('');
      onSingleClick?.();
      navigate('/admin/login');
    } catch {
      setError('Unable to verify passkey right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={title}
        aria-label="TravelMate AI home"
        className={`cursor-pointer text-left ${className}`}
      >
        {children}
      </button>

      {modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-passkey-title"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0e1512]/75 p-4 backdrop-blur-sm"
            onClick={closeModal}
          >
            <div
              className="relative w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close admin passkey dialog"
                className="absolute top-4 right-4 inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-3">
                <img
                  src="/logo.png"
                  alt="TravelMate AI logo"
                  className="h-12 w-12 shrink-0 rounded-xl bg-[#071018] object-cover ring-1 ring-line"
                />
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gold">
                    <Lock className="h-3 w-3" />
                    <span>Restricted Access</span>
                  </div>
                  <h2 id="admin-passkey-title" className="font-display text-lg font-semibold text-ink">
                    Admin Passkey
                  </h2>
                </div>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                Enter your server-verified passkey to open the Admin Sign In portal. Owner Google
                verification is still required after this step.
              </p>

              {error && (
                <p
                  role="alert"
                  className="mt-3 rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200"
                >
                  {error}
                </p>
              )}

              <form onSubmit={handleSubmit} className="mt-4 space-y-3">
                <div className="relative flex items-center">
                  <KeyRound className="pointer-events-none absolute left-3 h-4 w-4 text-ink-subtle" />
                  <input
                    type="password"
                    autoFocus
                    value={passkey}
                    onChange={(e) => setPasskey(e.target.value)}
                    placeholder="Enter admin passkey"
                    className="h-10 w-full rounded-lg border border-line bg-canvas pl-9 pr-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{submitting ? 'Verifying…' : 'Continue to Admin Login'}</span>
                </button>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
