import { DESTINATION_CATEGORIES } from '../../config/appConfig';
import { useLanguage } from '../../modules/i18n/LanguageContext';
import type { DestinationCategoryId } from '../../types/domain';

interface CategoryStripProps {
  selected: DestinationCategoryId | 'all';
  counts: Record<DestinationCategoryId | 'all', number>;
  onSelect: (category: DestinationCategoryId | 'all') => void;
}

export function CategoryStrip({ selected, counts, onSelect }: CategoryStripProps) {
  const { td, translateCategoryShort } = useLanguage();

  return (
    <div className="relative mb-6">
      <div
        className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-2 pe-10 sm:mx-0 sm:px-0 sm:pe-10"
        role="tablist"
        aria-label={td('Filter destinations by category')}
      >
      <button
        type="button"
        role="tab"
        aria-selected={selected === 'all'}
        onClick={() => onSelect('all')}
        className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 text-xs font-medium transition-colors ${
          selected === 'all'
            ? 'border-accent bg-accent text-white'
            : 'border-line bg-surface text-ink-muted hover:border-gold hover:text-ink'
        }`}
      >
        <span>{td('All')}</span>
        <span
          className={`tabular-nums ${selected === 'all' ? 'text-white/80' : 'text-ink-subtle'}`}
        >
          {counts.all ?? 0}
        </span>
      </button>

      {DESTINATION_CATEGORIES.map((cat) => {
        const count = counts[cat.id] ?? 0;
        const active = selected === cat.id;
        return (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(cat.id)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 text-xs font-medium transition-colors ${
              active
                ? 'border-accent bg-accent text-white'
                : 'border-line bg-surface text-ink-muted hover:border-gold hover:text-ink'
            }`}
          >
            <span>{translateCategoryShort(cat.id, cat.shortLabel)}</span>
            <span className={`tabular-nums ${active ? 'text-white/80' : 'text-ink-subtle'}`}>
              {count}
            </span>
          </button>
        );
      })}
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 end-0 bottom-2 w-12 bg-gradient-to-l from-canvas to-transparent rtl:bg-gradient-to-r"
      />
    </div>
  );
}
