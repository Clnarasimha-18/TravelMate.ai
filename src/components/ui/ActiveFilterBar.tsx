import { X } from 'lucide-react';
import { getCategoryShortLabel } from '../../config/appConfig';
import {
  getBudgetFilterLabel,
  getInterestFilterLabel,
  getSeasonFilterLabel,
} from '../../modules/destinations/filters';
import { useLanguage } from '../../modules/i18n/LanguageContext';
import type { DestinationFilters } from '../../types/domain';

interface ActiveFilterBarProps {
  filters: DestinationFilters;
  onPatch: (patch: Partial<DestinationFilters>) => void;
  onResetAll: () => void;
}

interface FilterChipItem {
  key: string;
  label: string;
  onRemove: () => void;
}

export function ActiveFilterBar({ filters, onPatch, onResetAll }: ActiveFilterBarProps) {
  const { td, translateCategoryShort, translateRegion, translateType } = useLanguage();
  const items: FilterChipItem[] = [];

  if (filters.query.trim()) {
    items.push({
      key: 'query',
      label: `${td('Search')}: "${filters.query.trim()}"`,
      onRemove: () => onPatch({ query: '' }),
    });
  }
  if (filters.country !== 'all') {
    items.push({
      key: 'country',
      label: `${td('Country')}: ${td(filters.country)}`,
      onRemove: () => onPatch({ country: 'all', state: 'all', city: 'all' }),
    });
  }
  if (filters.category !== 'all') {
    items.push({
      key: 'category',
      label: `${td('Category')}: ${translateCategoryShort(filters.category, getCategoryShortLabel(filters.category))}`,
      onRemove: () => onPatch({ category: 'all' }),
    });
  }
  if (filters.region !== 'all') {
    items.push({
      key: 'region',
      label: `${td('Region')}: ${translateRegion(filters.region)}`,
      onRemove: () => onPatch({ region: 'all' }),
    });
  }
  if (filters.state !== 'all') {
    items.push({
      key: 'state',
      label: `${td('State')}: ${td(filters.state)}`,
      onRemove: () => onPatch({ state: 'all', city: 'all' }),
    });
  }
  if (filters.city !== 'all') {
    items.push({
      key: 'city',
      label: `${td('City')}: ${td(filters.city)}`,
      onRemove: () => onPatch({ city: 'all' }),
    });
  }
  if (filters.type !== 'all') {
    items.push({
      key: 'type',
      label: `${td('Type')}: ${translateType(filters.type)}`,
      onRemove: () => onPatch({ type: 'all' }),
    });
  }
  if (filters.season !== 'all') {
    items.push({
      key: 'season',
      label: `${td('Season')}: ${td(getSeasonFilterLabel(filters.season))}`,
      onRemove: () => onPatch({ season: 'all' }),
    });
  }
  if (filters.interest !== 'all') {
    items.push({
      key: 'interest',
      label: `${td('Interest')}: ${td(getInterestFilterLabel(filters.interest))}`,
      onRemove: () => onPatch({ interest: 'all' }),
    });
  }
  if (filters.budget !== 'all') {
    items.push({
      key: 'budget',
      label: `${td('Budget')}: ${td(getBudgetFilterLabel(filters.budget))}`,
      onRemove: () => onPatch({ budget: 'all' }),
    });
  }
  if (filters.onlyTrending) {
    items.push({
      key: 'trending',
      label: td('Trending only'),
      onRemove: () => onPatch({ onlyTrending: false }),
    });
  }
  if (filters.onlyHiddenGems) {
    items.push({
      key: 'hidden',
      label: td('Hidden gems only'),
      onRemove: () => onPatch({ onlyHiddenGems: false }),
    });
  }
  if (filters.onlyFavourites) {
    items.push({
      key: 'favourites',
      label: td('Saved favourites only'),
      onRemove: () => onPatch({ onlyFavourites: false }),
    });
  }

  if (items.length === 0) return null;

  return (
    <div
      className="mb-5 flex flex-wrap items-center gap-2 border-b border-line pb-4"
      aria-label={td('Active filters')}
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={item.onRemove}
          aria-label={`${td('Remove filter')} ${item.label}`}
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent-text"
        >
          <span>{item.label}</span>
          <X className="h-3.5 w-3.5 text-ink-subtle" />
        </button>
      ))}
      <button
        type="button"
        onClick={onResetAll}
        className="ms-1 whitespace-nowrap text-xs font-medium text-accent-text hover:underline"
      >
        {td('Clear all')}
      </button>
    </div>
  );
}
