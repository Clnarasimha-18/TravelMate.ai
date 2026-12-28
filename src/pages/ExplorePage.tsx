import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  PlusCircle,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { DESTINATION_CATEGORIES } from '../config/appConfig';
import { useAppState } from '../modules/auth/AuthContext';
import { useLanguage } from '../modules/i18n/LanguageContext';
import { useSuggestPlace } from '../modules/suggestions/SuggestPlaceContext';
import {
  countActiveFilters,
  DEFAULT_FILTERS,
  extractCategoryCounts,
  extractTaggedBudgetTiers,
  extractUniqueCities,
  extractUniqueCountries,
  extractUniqueRegions,
  extractUniqueStates,
  filterAndSortDestinations,
  INTEREST_FILTER_OPTIONS,
  SEASON_FILTER_OPTIONS,
} from '../modules/destinations/filters';
import type {
  BudgetFilter,
  DestinationCategoryId,
  DestinationFilters,
  DestinationType,
  SeasonFilter,
} from '../types/domain';
import { DestinationCard } from '../components/ui/DestinationCard';
import { CategoryStrip } from '../components/ui/CategoryStrip';
import { ActiveFilterBar } from '../components/ui/ActiveFilterBar';
import { EmptyState } from '../components/ui/EmptyState';

const PAGE_SIZE = 24;

const DESTINATION_TYPES: DestinationType[] = [
  'Heritage',
  'Spiritual',
  'Nature',
  'Coastal',
  'Urban',
  'Adventure',
  'Leisure',
];

function parseInitialPage(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.floor(n);
}

function buildPaginationSlots(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const slots: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) slots.push('ellipsis');
  for (let p = left; p <= right; p += 1) slots.push(p);
  if (right < total - 1) slots.push('ellipsis');
  slots.push(total);
  return slots;
}

export function ExplorePage() {
  const { destinations, favouriteIds } = useAppState();
  const { openSuggestPlace } = useSuggestPlace();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const initialQuery = searchParams.get('q') ?? '';
  const initialPage = parseInitialPage(searchParams.get('page'));

  const [page, setPage] = useState<number>(initialPage);
  const [endPage, setEndPage] = useState<number>(initialPage);

  const [filters, setFilters] = useState<DestinationFilters>(() => ({
    ...DEFAULT_FILTERS,
    query: initialQuery,
    country: searchParams.get('country') ?? 'all',
    category: (searchParams.get('category') as DestinationCategoryId | 'all') || 'all',
    state: searchParams.get('state') ?? 'all',
    city: searchParams.get('city') ?? 'all',
    region: searchParams.get('region') ?? 'all',
    type: (searchParams.get('type') as DestinationType | 'all') || 'all',
    season: (searchParams.get('season') as SeasonFilter) || 'all',
    budget: (searchParams.get('budget') as BudgetFilter) || 'all',
    interest: searchParams.get('interest') ?? 'all',
    onlyHiddenGems: searchParams.get('hidden') === 'true',
    onlyTrending: searchParams.get('trending') === 'true',
    onlyFavourites: searchParams.get('fav') === 'true',
    sortBy:
      (searchParams.get('sort') as DestinationFilters['sortBy']) ||
      (initialQuery.trim() ? 'relevance' : 'popular'),
  }));

  const patchFilters = (patch: Partial<DestinationFilters>) => {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      if (patch.query !== undefined) {
        const hadQuery = prev.query.trim().length > 0;
        const hasQuery = patch.query.trim().length > 0;
        if (!hadQuery && hasQuery && prev.sortBy === 'popular') {
          next.sortBy = 'relevance';
        } else if (hadQuery && !hasQuery && prev.sortBy === 'relevance') {
          next.sortBy = 'popular';
        }
      }
      return next;
    });
    setPage(1);
    setEndPage(1);
  };

  useEffect(() => {
    const nextParams = new URLSearchParams();
    if (filters.query.trim()) nextParams.set('q', filters.query.trim());
    if (filters.country !== 'all') nextParams.set('country', filters.country);
    if (filters.category !== 'all') nextParams.set('category', filters.category);
    if (filters.state !== 'all') nextParams.set('state', filters.state);
    if (filters.city !== 'all') nextParams.set('city', filters.city);
    if (filters.region !== 'all') nextParams.set('region', filters.region);
    if (filters.type !== 'all') nextParams.set('type', filters.type);
    if (filters.season !== 'all') nextParams.set('season', filters.season);
    if (filters.budget !== 'all') nextParams.set('budget', filters.budget);
    if (filters.interest !== 'all') nextParams.set('interest', filters.interest);
    if (filters.onlyHiddenGems) nextParams.set('hidden', 'true');
    if (filters.onlyTrending) nextParams.set('trending', 'true');
    if (filters.onlyFavourites) nextParams.set('fav', 'true');
    if (filters.sortBy !== (filters.query.trim() ? 'relevance' : 'popular')) {
      nextParams.set('sort', filters.sortBy);
    }
    if (page > 1) nextParams.set('page', String(page));
    setSearchParams(nextParams, { replace: true });
  }, [filters, page, setSearchParams]);

  const countries = useMemo(() => extractUniqueCountries(destinations), [destinations]);
  const states = useMemo(
    () => extractUniqueStates(destinations, filters.country),
    [destinations, filters.country],
  );
  const cities = useMemo(
    () => extractUniqueCities(destinations, filters.state),
    [destinations, filters.state],
  );
  const regions = useMemo(() => extractUniqueRegions(destinations), [destinations]);
  const taggedBudgetTiers = useMemo(
    () => extractTaggedBudgetTiers(destinations),
    [destinations],
  );
  const categoryCounts = useMemo(() => extractCategoryCounts(destinations), [destinations]);

  const results = useMemo(
    () => filterAndSortDestinations(destinations, filters, favouriteIds),
    [destinations, filters, favouriteIds],
  );

  const regionBreakdown = useMemo(() => {
    const queryActive = filters.query.trim().length > 0;
    if (!queryActive && filters.region === 'all') return [];
    const base = filterAndSortDestinations(
      destinations,
      { ...filters, region: 'all' },
      favouriteIds,
    );
    const counts = new Map<string, number>();
    for (const d of base) {
      counts.set(d.region, (counts.get(d.region) ?? 0) + 1);
    }
    const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    if (entries.length <= 1 && filters.region === 'all') return [];
    return entries;
  }, [destinations, filters, favouriteIds]);

  const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const safeStartPage = Math.min(page, totalPages);
  const safeEndPage = Math.min(Math.max(endPage, safeStartPage), totalPages);
  const startIdx = (safeStartPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(safeEndPage * PAGE_SIZE, results.length);
  const visibleResults = useMemo(
    () => results.slice(startIdx, endIdx),
    [results, startIdx, endIdx],
  );

  const activeFilterCount = countActiveFilters(filters);
  const seasonGroups = useMemo(
    () => ({
      seasons: SEASON_FILTER_OPTIONS.filter((o) => o.group === 'season'),
      months: SEASON_FILTER_OPTIONS.filter((o) => o.group === 'month'),
    }),
    [],
  );

  const resetAll = () => {
    setFilters({ ...DEFAULT_FILTERS });
    setPage(1);
    setEndPage(1);
  };

  const goToPage = (targetPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, targetPage));
    setPage(clamped);
    setEndPage(clamped);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoadMore = () => {
    setEndPage((prev) => Math.min(totalPages, prev + 1));
  };

  const paginationSlots = useMemo(
    () => buildPaginationSlots(safeEndPage, totalPages),
    [safeEndPage, totalPages],
  );

  const { t, td, translateCategoryShort, translateRegion, translateType } = useLanguage();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {t('explorePageTitle')}
          </h1>
          <p className="mt-2 text-sm text-ink-muted sm:text-base">
            {td('Showing')}{' '}
            <span className="font-medium text-ink tabular-nums">{results.length}</span> {td('of')}{' '}
            <span className="tabular-nums">{destinations.length}</span> {td('destinations across')}{' '}
            <span className="tabular-nums">{states.length}</span>{' '}
            {countries.length === 1 && countries[0] === 'India'
              ? td('Indian states & Union Territories')
              : td('regions & states')}
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="explore-suggest-place-btn"
            onClick={() => openSuggestPlace({ prefillName: filters.query.trim() })}
            className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-accent/35 bg-accent-soft px-3.5 text-xs font-semibold text-accent-text transition-colors hover:border-accent hover:bg-accent hover:text-white"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>{td('Suggest a Missing Place')}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            aria-expanded={mobileFiltersOpen}
            className="inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted lg:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>
              {mobileFiltersOpen ? td('Hide Filters') : td('Filters')}
              {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </span>
          </button>
        </div>
      </div>

      {/* Horizontal Category Discovery Strip */}
      <CategoryStrip
        selected={filters.category}
        counts={categoryCounts}
        onSelect={(category) => patchFilters({ category })}
      />

      {/* Search + Sort Bar */}
      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <input
            type="text"
            value={filters.query}
            onChange={(e) => patchFilters({ query: e.target.value })}
            placeholder={td('Search place, city, state, attraction, or tag...')}
            aria-label={td('Search destinations')}
            className="h-10 w-full rounded-lg border border-line bg-surface-muted pe-9 ps-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:bg-surface focus:outline-none"
          />
          {filters.query && (
            <button
              type="button"
              onClick={() => patchFilters({ query: '' })}
              aria-label={td('Clear search query')}
              className="absolute top-1/2 end-2 -translate-y-1/2 rounded p-1 text-ink-subtle hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="sort-select"
            className="whitespace-nowrap text-xs font-medium text-ink-muted"
          >
            {td('Sort by')}
          </label>
          <select
            id="sort-select"
            value={filters.sortBy}
            onChange={(e) =>
              patchFilters({ sortBy: e.target.value as DestinationFilters['sortBy'] })
            }
            className="h-10 rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="relevance">{td('Relevance')}</option>
            <option value="popular">{td('Popularity')}</option>
            <option value="name-asc">{td('Name (A–Z)')}</option>
            <option value="name-desc">{td('Name (Z–A)')}</option>
            <option value="state">{td('State / UT')}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Filter Sidebar */}
        <aside
          className={`${mobileFiltersOpen ? 'block' : 'hidden'} space-y-5 lg:col-span-3 lg:block`}
          aria-label={td('Destination filters')}
        >
          <div className="space-y-4 rounded-xl border border-line bg-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-ink">{td('Filter results')}</h2>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="text-xs font-medium text-accent-text hover:underline"
                >
                  {td('Reset all')} ({activeFilterCount})
                </button>
              )}
            </div>

            <div>
              <label
                htmlFor="filter-country"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                {td('Country')}
              </label>
              <select
                id="filter-country"
                value={filters.country}
                onChange={(e) =>
                  patchFilters({ country: e.target.value, state: 'all', city: 'all' })
                }
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="all">{td('All countries')} ({countries.length})</option>
                {countries.map((c) => (
                  <option key={c} value={c}>
                    {td(c)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-region"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                {td('Region')}
              </label>
              <select
                id="filter-region"
                value={filters.region}
                onChange={(e) => patchFilters({ region: e.target.value })}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="all">{td('All regions')}</option>
                {regions.map((region) => (
                  <option key={region} value={region}>
                    {translateRegion(region)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-state"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                {td('State / Union Territory')}
              </label>
              <select
                id="filter-state"
                value={filters.state}
                onChange={(e) => patchFilters({ state: e.target.value, city: 'all' })}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="all">{td('All states & UTs')} ({states.length})</option>
                {states.map((st) => (
                  <option key={st} value={st}>
                    {td(st)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-city"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                {td('City / District')}
              </label>
              <select
                id="filter-city"
                value={filters.city}
                onChange={(e) => patchFilters({ city: e.target.value })}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="all">{td('All cities')} ({cities.length})</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {td(c)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-category"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                {td('Category')}
              </label>
              <select
                id="filter-category"
                value={filters.category}
                onChange={(e) =>
                  patchFilters({ category: e.target.value as DestinationCategoryId | 'all' })
                }
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="all">{td('All categories')} ({categoryCounts.all ?? 0})</option>
                {[...DESTINATION_CATEGORIES]
                  .sort((a, b) => (categoryCounts[b.id] ?? 0) - (categoryCounts[a.id] ?? 0))
                  .map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {translateCategoryShort(cat.id, cat.label)} ({categoryCounts[cat.id] ?? 0})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-type"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                {td('Destination type')}
              </label>
              <select
                id="filter-type"
                value={filters.type}
                onChange={(e) => patchFilters({ type: e.target.value as DestinationType | 'all' })}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="all">{td('All types')}</option>
                {DESTINATION_TYPES.map((typeItem) => (
                  <option key={typeItem} value={typeItem}>
                    {translateType(typeItem)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-season"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                {td('Best season / month')}
              </label>
              <select
                id="filter-season"
                value={filters.season}
                onChange={(e) => patchFilters({ season: e.target.value as SeasonFilter })}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="all">{td('Any season')}</option>
                <optgroup label={td('Seasons')}>
                  {seasonGroups.seasons.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {td(opt.label)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={td('Specific month')}>
                  {seasonGroups.months.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {td(opt.label)}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-interest"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                {td('Travel interest')}
              </label>
              <select
                id="filter-interest"
                value={filters.interest}
                onChange={(e) => patchFilters({ interest: e.target.value })}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="all">{td('All interests')}</option>
                {INTEREST_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {td(opt.label)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-budget"
                className="mb-1.5 block text-xs font-medium text-ink-muted"
              >
                {td('Budget / entry note')}
              </label>
              <select
                id="filter-budget"
                value={filters.budget}
                onChange={(e) => patchFilters({ budget: e.target.value as BudgetFilter })}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="all">{td('All entry & budget notes')}</option>
                <option value="free-noted">{td('Free general entry noted')}</option>
                {taggedBudgetTiers.map((tier) => (
                  <option key={tier} value={tier}>
                    {td(tier)}
                  </option>
                ))}
              </select>
              {taggedBudgetTiers.length === 0 && (
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-subtle">
                  {td('Matches verified entry notes only — no estimated prices are invented.')}
                </p>
              )}
            </div>

            <div className="space-y-2.5 border-t border-line pt-4">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-muted">
                <input
                  type="checkbox"
                  checked={filters.onlyTrending}
                  onChange={(e) => patchFilters({ onlyTrending: e.target.checked })}
                  className="h-4 w-4 rounded border-line text-accent focus:ring-accent"
                />
                <span>{td('Trending only')}</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-muted">
                <input
                  type="checkbox"
                  checked={filters.onlyHiddenGems}
                  onChange={(e) => patchFilters({ onlyHiddenGems: e.target.checked })}
                  className="h-4 w-4 rounded border-line text-accent focus:ring-accent"
                />
                <span>{td('Hidden gems only')}</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-muted">
                <input
                  type="checkbox"
                  checked={filters.onlyFavourites}
                  onChange={(e) => patchFilters({ onlyFavourites: e.target.checked })}
                  className="h-4 w-4 rounded border-line text-accent focus:ring-accent"
                />
                <span>
                  {td('Saved favourites only')}{' '}
                  <span className="tabular-nums text-ink-subtle">({favouriteIds.length})</span>
                </span>
              </label>
            </div>
          </div>
        </aside>

        {/* Results Grid */}
        <div className="lg:col-span-9">
          <ActiveFilterBar
            filters={filters}
            onPatch={patchFilters}
            onResetAll={resetAll}
          />

          {regionBreakdown.length > 0 && (
            <div
              className="mb-5 flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-3"
              aria-label={td('Results by region')}
            >
              <span className="me-1 text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                {td('By region')}:
              </span>
              <button
                type="button"
                onClick={() => patchFilters({ region: 'all' })}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  filters.region === 'all'
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface-muted text-ink-muted hover:border-accent hover:text-ink'
                }`}
              >
                {td('All regions')} ({regionBreakdown.reduce((sum, [, c]) => sum + c, 0)})
              </button>
              {regionBreakdown.map(([reg, count]) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => patchFilters({ region: reg })}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    filters.region === reg
                      ? 'border-accent bg-accent text-white'
                      : 'border-line bg-surface-muted text-ink-muted hover:border-accent hover:text-ink'
                  }`}
                >
                  {translateRegion(reg)} ({count})
                </button>
              ))}
            </div>
          )}

          {results.length === 0 ? (
            <EmptyState
              title={td('No matching destinations found')}
              description={
                filters.onlyFavourites && favouriteIds.length === 0
                  ? td('You have not saved any favourites yet. Heart any destination to see it here.')
                  : td('Try clearing one of your active filters or searching with a broader city, state, or season.')
              }
              action={
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={resetAll}
                    className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
                  >
                    {td('Clear all filters')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openSuggestPlace({ prefillName: filters.query.trim() })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-gold/60 bg-surface px-4 py-2 text-sm font-medium text-ink hover:border-gold"
                  >
                    <PlusCircle className="h-4 w-4 text-gold" />
                    <span>{td('Suggest a Missing Place')}</span>
                  </button>
                </div>
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {visibleResults.map((dest) => (
                  <DestinationCard key={dest.id} destination={dest} />
                ))}
              </div>

              {/* Incremental Load More + Numbered Pagination */}
              {totalPages > 1 && (
                <div className="mt-8 space-y-4">
                  {safeEndPage < totalPages && (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={handleLoadMore}
                        className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-surface px-6 text-sm font-medium text-ink transition-colors hover:border-accent hover:text-accent-text"
                      >
                        <span>
                          {td('Load')}{' '}
                          <span className="tabular-nums">
                            {Math.min(PAGE_SIZE, results.length - endIdx)}
                          </span>{' '}
                          {td('more destinations')}
                        </span>
                      </button>
                    </div>
                  )}

                  <nav
                    aria-label={td('Destination results pagination')}
                    className="flex flex-col items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 sm:flex-row"
                  >
                    <p className="text-xs text-ink-muted tabular-nums">
                      {td('Showing')} {startIdx + 1}–{endIdx} {td('of')} {results.length} {td('destinations')}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeStartPage <= 1}
                        onClick={() => goToPage(safeStartPage - 1)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface-muted px-2.5 text-xs font-medium text-ink hover:bg-surface disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                        <span>{td('Prev')}</span>
                      </button>

                      {paginationSlots.map((slot, idx) =>
                        slot === 'ellipsis' ? (
                          <span
                            key={`ellipsis-${idx}`}
                            className="px-1.5 text-xs text-ink-subtle"
                            aria-hidden="true"
                          >
                            …
                          </span>
                        ) : (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => goToPage(slot)}
                            aria-current={slot === safeEndPage ? 'page' : undefined}
                            className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-xs font-medium tabular-nums transition-colors ${
                              slot >= safeStartPage && slot <= safeEndPage
                                ? 'border-accent bg-accent text-white'
                                : 'border-line bg-surface text-ink-muted hover:border-gold hover:text-ink'
                            }`}
                          >
                            {slot}
                          </button>
                        ),
                      )}

                      <button
                        type="button"
                        disabled={safeEndPage >= totalPages}
                        onClick={() => goToPage(safeEndPage + 1)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface-muted px-2.5 text-xs font-medium text-ink hover:bg-surface disabled:opacity-40"
                      >
                        <span>{td('Next')}</span>
                        <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
                      </button>
                    </div>
                  </nav>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
