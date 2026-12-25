import { useEffect, useRef, useState } from 'react';
import { Monitor, Moon, Sun, Check } from 'lucide-react';
import { useTheme, type ThemeMode } from './ThemeContext';
import { useLanguage } from '../i18n/LanguageContext';
import type { TranslationKey } from '../i18n/en';

const THEME_OPTIONS: Array<{ id: ThemeMode; labelKey: TranslationKey }> = [
  { id: 'light', labelKey: 'light' },
  { id: 'dark', labelKey: 'dark' },
  { id: 'system', labelKey: 'system' },
];

function ThemeIcon({ mode, className = 'h-4 w-4' }: { mode: ThemeMode; className?: string }) {
  if (mode === 'dark') return <Moon className={className} />;
  if (mode === 'light') return <Sun className={className} />;
  return <Monitor className={className} />;
}

/** Compact Navbar dropdown selector with Light / Dark / System options. */
export function ThemeMenuButton({
  placement = 'down-end',
}: {
  placement?: 'down-end' | 'right-end';
} = {}) {
  const { themeMode, resolvedTheme, setThemeMode } = useTheme();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const popoverPosition =
    placement === 'right-end'
      ? 'start-full bottom-0 ms-2'
      : 'end-0 mt-2';

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Change theme (currently ${themeMode}, displaying ${resolvedTheme})`}
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid="theme-menu-button"
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
      >
        <ThemeIcon mode={themeMode} className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Theme preference"
          className={`absolute ${popoverPosition} w-48 rounded-xl border border-line bg-surface p-1.5 shadow-lg z-50`}
        >
          {THEME_OPTIONS.map((opt) => {
            const active = themeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                data-testid={`theme-option-${opt.id}`}
                onClick={() => {
                  setThemeMode(opt.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                  active
                    ? 'bg-accent-soft text-accent font-medium'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <span className="flex items-center gap-2">
                  <ThemeIcon mode={opt.id} className="h-4 w-4 shrink-0" />
                  <span>{t(opt.labelKey)}</span>
                </span>
                {active && <Check className="h-3.5 w-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Full segmented switcher for User Settings and Sidebar/Mobile Menu. */
export function ThemeSegmentedControl({
  stacked = false,
  compact = false,
}: {
  stacked?: boolean;
  compact?: boolean;
} = {}) {
  const { themeMode, setThemeMode } = useTheme();
  const { t } = useLanguage();

  return (
    <div
      role="radiogroup"
      aria-label={t('appearance')}
      className={`grid grid-cols-3 rounded-lg border border-line bg-surface-muted ${
        compact ? 'gap-0.5 p-0.5' : stacked ? 'gap-1 rounded-xl p-1' : 'gap-2 rounded-xl p-1'
      }`}
    >
      {THEME_OPTIONS.map((opt) => {
        const active = themeMode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={t(opt.labelKey)}
            onClick={() => setThemeMode(opt.id)}
            className={`flex min-w-0 items-center justify-center rounded-md font-medium transition-colors ${
              compact
                ? 'gap-1 px-1.5 py-1.5 text-[11px]'
                : stacked
                  ? 'flex-col gap-1 rounded-lg px-1.5 py-2 text-[11px]'
                  : 'gap-1.5 rounded-lg px-3 py-2 text-xs'
            } ${
              active
                ? 'bg-surface text-ink shadow-sm border border-line'
                : 'text-ink-muted hover:text-ink border border-transparent'
            }`}
          >
            <ThemeIcon mode={opt.id} className={compact ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'} />
            <span className="truncate">{t(opt.labelKey)}</span>
          </button>
        );
      })}
    </div>
  );
}
