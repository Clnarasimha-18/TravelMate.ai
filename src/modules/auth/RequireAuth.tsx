import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAppState } from './AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, authReady, openAuthModal } = useAppState();
  const { tx, td } = useLanguage();
  const location = useLocation();
  const requestedPath = `${location.pathname}${location.search}`;

  useEffect(() => {
    if (authReady && !user) {
      openAuthModal('login', {
        reason: tx('loginRequiredMsg'),
        redirectTo: requestedPath,
      });
    }
  }, [authReady, user, openAuthModal, requestedPath, tx]);

  if (!authReady) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-ink-muted">
        <Loader2 className="h-6 w-6 animate-spin text-accent-text" />
        <p className="text-sm font-medium">{td('Checking your session…')}</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
