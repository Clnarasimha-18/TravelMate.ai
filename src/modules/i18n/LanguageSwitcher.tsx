import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search } from 'lucide-react';
import { filterLanguages, type LanguageOption } from './languages';
import { useLanguage } from './LanguageContext';

interface LanguageSwitcherProps {
  variant?: 'sidebar' | 'icon';
  placement?: 'up-start' | 'right-end' | 'down-end';
}

export function LanguageSwitcher({
  variant = 'sidebar',
  placement = 'up-start',
}: LanguageSwitcherProps) {
  const { language, setLanguageCode, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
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
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const filtered = useMemo(() => filterLanguages(query), [query]);
  const indian = useMemo(() => filtered.filter((l) => l.group === 'indian'), [filtered]);
  const world = useMemo(() => filtered.filter((l) => l.group === 'world'), [filtered]);

  const popoverPosition =
    placement === 'right-end'
      ? 'start-full bottom-0 ms-2'
      : placement === 'down-end'
        ? 'end-0 top-full mt-2'
        : 'inset-x-0 bottom-full mb-2';

  const handleSelect = (opt: LanguageOption) => {
    setLanguageCode(opt.code);
    setOpen(false);
  };

  const renderOption = (opt: LanguageOption) => {
    const active = opt.code === language.code;
    return (
      <button
        key={opt.code}
        type="button"
        role="option"
        aria-selected={active}
        data-testid={`lang-option-${opt.code}`}
        onClick={() => handleSelect(opt)}
        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors ${
          active
            ? 'bg-accent-soft font-medium text-accent-text'
            : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-medium text-ink">{opt.nativeName}</span>
            {!opt.hasFullUi && (
              <span className="shrink-0 rounded border border-line px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-ink-subtle">
                AI
              </span>
            )}
          </div>
          <div className="truncate text-[11px] text-ink-subtle">
            {opt.name} · {opt.code.toUpperCase()}
          </div>
        </div>
        {active && <Check className="h-3.5 w-3.5 shrink-0 text-accent-text" />}
      </button>
    );
  };

  return (
    <div ref={wrapperRef} className="relative">
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={`${t('language')}: ${language.name}`}
          title={`${t('language')}: ${language.nativeName} (${language.name})`}
          aria-expanded={open}
          aria-haspopup="listbox"
          data-testid="language-switcher-button"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
        >
          <Globe className="h-4 w-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={`${t('language')}: ${language.name}`}
          aria-expanded={open}
          aria-haspopup="listbox"
          data-testid="language-switcher-button"
          className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-accent-text hover:text-accent-text"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Globe className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
            <span className="truncate">{language.nativeName}</span>
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={t('language')}
          data-testid="language-switcher-popover"
          className={`absolute ${popoverPosition} z-50 w-64 max-w-[85vw] overflow-hidden rounded-xl border border-line bg-surface shadow-xl`}
        >
          <div className="border-b border-line p-2">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute start-2.5 h-3.5 w-3.5 text-ink-subtle" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('searchLanguages')}
                aria-label={t('searchLanguages')}
                data-testid="language-search-input"
                className="h-8 w-full rounded-lg border border-line bg-surface-muted pe-2.5 ps-8 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div
            role="listbox"
            aria-label={t('language')}
            className="max-h-72 overflow-y-auto p-1.5"
          >
            {indian.length > 0 && (
              <div className="mb-1.5">
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                  {t('indianLanguages')} ({indian.length})
                </p>
                <div className="space-y-0.5">{indian.map(renderOption)}</div>
              </div>
            )}

            {world.length > 0 && (
              <div>
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                  {t('internationalLanguages')} ({world.length})
                </p>
                <div className="space-y-0.5">{world.map(renderOption)}</div>
              </div>
            )}

            {filtered.length === 0 && (
              <p className="px-3 py-6 text-center text-xs text-ink-subtle">
                {t('noLanguagesMatch')}
              </p>
            )}
          </div>

          <div className="border-t border-line bg-surface-muted px-3 py-1.5 text-[10px] text-ink-subtle">
            {t('aiFallbackHint')}
          </div>
        </div>
      )}
    </div>
  );
}
