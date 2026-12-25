import { ArrowLeft } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useNavigationHistory } from '../../modules/navigation/NavigationHistoryContext';
import { useLanguage } from '../../modules/i18n/LanguageContext';

const SUBPAGE_PATHS_WITH_TOP_BAR = new Set([
  '/dashboard',
  '/explore',
  '/planner',
  '/journey',
  '/map',
  '/polls',
  '/groups',
  '/admin',
]);

interface BackButtonProps {
  variant?: 'hero' | 'page';
  className?: string;
}

export function TopLeftBackButton({ variant = 'page', className = '' }: BackButtonProps) {
  const { backTarget, canGoBack, goBack } = useNavigationHistory();
  const { t, td } = useLanguage();

  const translatedTarget = backTarget.label ? td(backTarget.label) : '';
  const label = canGoBack && translatedTarget ? t('backTo', { label: translatedTarget }) : t('back');
  const title = label;

  if (variant === 'hero') {
    return (
      <button
        type="button"
        onClick={goBack}
        disabled={!canGoBack}
        aria-label={label}
        title={title}
        data-testid="top-left-back-button"
        className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium backdrop-blur-md transition-colors whitespace-nowrap ${
          canGoBack
            ? 'border-white/25 bg-slate-950/50 text-white hover:bg-slate-950/70'
            : 'cursor-not-allowed border-white/15 bg-slate-950/30 text-white/55'
        } ${className}`}
      >
        <ArrowLeft className="h-4 w-4 shrink-0 rtl:rotate-180" />
        <span>{t('back')}</span>
        {canGoBack && translatedTarget && (
          <span className="text-xs font-normal text-white/75">· {translatedTarget}</span>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={goBack}
      disabled={!canGoBack}
      aria-label={label}
      title={title}
      data-testid="top-left-back-button"
      className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
        canGoBack
          ? 'border-line bg-surface text-ink hover:bg-surface-muted'
          : 'cursor-not-allowed border-line/60 bg-surface/60 text-ink-subtle opacity-60'
      } ${className}`}
    >
      <ArrowLeft className="h-4 w-4 shrink-0 rtl:rotate-180" />
      <span>{label}</span>
    </button>
  );
}

/**
 * Renders the top-left Back button bar above standard pages.
 * Home renders the hero-styled variant directly over its banner image,
 * and Destination Detail renders its own contextual back link at the same spot.
 */
export function TopBackBar() {
  const { pathname } = useLocation();
  if (!SUBPAGE_PATHS_WITH_TOP_BAR.has(pathname)) {
    return null;
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
      <TopLeftBackButton variant="page" />
    </div>
  );
}
