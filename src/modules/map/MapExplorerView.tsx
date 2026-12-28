import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Loader2, MapPin, Plus, Route, Search, Trash2, X } from 'lucide-react';
import { useAppState } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { useLanguage } from '../i18n/LanguageContext';
import { getCategoryShortLabel } from '../../config/appConfig';
import { extractUniqueRegions, filterAndSortDestinations, resolveRegionQuery } from '../destinations/filters';
import {
  INDIA_OUTLINE_PATH,
  computeRouteDistanceKm,
  findNearestDestinations,
  projectIndiaCoords,
} from './geo';
import type { Destination } from '../../types/domain';

interface LiveMapPlace {
  placeName: string;
  formattedAddress: string;
  city: string;
  district: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
  placeId: string;
}


const CATEGORY_DOT_COLORS: Record<string, string> = {
  'temples-spiritual': '#b45309',
  'beaches-islands': '#0284c7',
  'historical-monuments': '#1b4332',
  'forts-palaces': '#9a3412',
  'waterfalls': '#0369a1',
  'hill-stations': '#2f7354',
  'mountains-valleys': '#7c2d12',
  'hidden-gems': '#525853',
  'lakes-rivers': '#2d6a4f',
  'amusement-parks': '#a67c37',
};

export function MapExplorerView() {
  const { destinations } = useAppState();
  const { resolvedTheme } = useTheme();
  const { tx, td, translateCategoryShort, translateRegion, formatDistanceKm, formatNumber } = useLanguage();
  const [searchParams] = useSearchParams();
  const initialFocus = searchParams.get('focus');
  const initialQuery = searchParams.get('q') ?? '';

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState<string>(initialQuery);
  const [appliedQuery, setAppliedQuery] = useState<string>(initialQuery);
  const [liveResults, setLiveResults] = useState<LiveMapPlace[]>([]);
  const [liveLoading, setLiveLoading] = useState<boolean>(false);
  const [liveError, setLiveError] = useState<string>('');
  const [livePin, setLivePin] = useState<LiveMapPlace | null>(null);

  const [selectedId, setSelectedId] = useState<string>(
    initialFocus && destinations.some((d) => d.id === initialFocus)
      ? initialFocus
      : destinations[0]?.id ?? '',
  );
  const [routeIds, setRouteIds] = useState<string[]>(['tirumala-temple', 'charminar', 'hampi']);

  const uniqueRegions = useMemo(() => extractUniqueRegions(destinations), [destinations]);

  const queryMatchesAllRegions = useMemo(
    () =>
      filterAndSortDestinations(destinations, {
        query: appliedQuery,
        category: categoryFilter as Destination['category'] | 'all',
        region: 'all',
        sortBy: appliedQuery.trim() ? 'relevance' : 'popular',
      }),
    [destinations, appliedQuery, categoryFilter],
  );

  const regionBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of queryMatchesAllRegions) {
      counts.set(d.region, (counts.get(d.region) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [queryMatchesAllRegions]);

  const visibleDestinations = useMemo(() => {
    if (regionFilter === 'all') return queryMatchesAllRegions;
    return queryMatchesAllRegions.filter((d) => d.region === regionFilter);
  }, [queryMatchesAllRegions, regionFilter]);

  const selected =
    !livePin
      ? (visibleDestinations.find((d) => d.id === selectedId) ??
        destinations.find((d) => d.id === selectedId) ??
        visibleDestinations[0] ??
        destinations[0])
      : null;

  const routeStops = useMemo(
    () =>
      routeIds
        .map((id) => destinations.find((d) => d.id === id))
        .filter((d): d is Destination => Boolean(d)),
    [routeIds, destinations],
  );

  const routeTotalKm = useMemo(() => computeRouteDistanceKm(routeStops), [routeStops]);

  const nearest = useMemo(() => {
    if (livePin) {
      const virtualOrigin = {
        id: '__live_pin__',
        latitude: livePin.latitude,
        longitude: livePin.longitude,
      } as Destination;
      return findNearestDestinations(virtualOrigin, destinations, 4);
    }
    return selected ? findNearestDestinations(selected, destinations, 3) : [];
  }, [livePin, selected, destinations]);

  const polylinePoints = routeStops
    .map((stop) => {
      const { x, y } = projectIndiaCoords(stop.latitude, stop.longitude);
      return `${x},${y}`;
    })
    .join(' ');

  const toggleStop = (id: string) => {
    setRouteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const uniqueCategories = useMemo(
    () => Array.from(new Set(destinations.map((d) => d.category))),
    [destinations],
  );

  const runLivePlaceSearch = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (trimmed.length < 2) {
      setLiveError(td('Enter at least 2 characters to search the live map.'));
      return;
    }
    setLiveLoading(true);
    setLiveError('');
    try {
      const res = await fetch(
        `/api/place-search?q=${encodeURIComponent(trimmed)}&indiaOnly=1`,
      );
      const data = (await res.json()) as { results?: LiveMapPlace[]; error?: string };
      if (!res.ok) {
        setLiveResults([]);
        setLiveError(data.error || td('Live map search is temporarily unavailable.'));
        return;
      }
      const list = Array.isArray(data.results) ? data.results : [];
      setLiveResults(list);
      if (list.length === 0) {
        setLiveError(td('No places found in India for that search.'));
      }
    } catch {
      setLiveResults([]);
      setLiveError(td('Could not reach live map search right now.'));
    } finally {
      setLiveLoading(false);
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    setAppliedQuery(trimmed);
    setLivePin(null);
    setLiveResults([]);
    setLiveError('');

    if (!trimmed) {
      return;
    }

    const detectedRegion = resolveRegionQuery(trimmed);
    const nextRegion = detectedRegion ?? regionFilter;
    if (detectedRegion) {
      setRegionFilter(detectedRegion);
    }

    const matches = filterAndSortDestinations(destinations, {
      query: trimmed,
      category: categoryFilter as Destination['category'] | 'all',
      region: detectedRegion ? 'all' : nextRegion,
      sortBy: 'relevance',
    });

    if (matches.length > 0) {
      setSelectedId(matches[0].id);
    } else if (trimmed.length >= 2) {
      void runLivePlaceSearch(trimmed);
    }
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedQuery('');
    setRegionFilter('all');
    setLivePin(null);
    setLiveResults([]);
    setLiveError('');
  };

  const handleSelectDestination = (dest: Destination) => {
    setLivePin(null);
    setSelectedId(dest.id);
  };

  const handleSelectLivePlace = (place: LiveMapPlace) => {
    setLivePin(place);
  };

  const hasActiveFilter =
    appliedQuery.trim().length > 0 || regionFilter !== 'all' || categoryFilter !== 'all';

  const isDark = resolvedTheme === 'dark';

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {tx('mapTitle')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted sm:text-base">
            {tx('mapSubtitle')} ({formatNumber(destinations.length)})
          </p>
        </div>

        <Link
          to="/journey"
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-4 text-xs font-medium text-white hover:bg-accent-hover"
        >
          <Route className="h-4 w-4" />
          <span>{td('Live Google Maps Route Planner')}</span>
        </Link>
      </div>

      {/* Search & Filter Toolbar */}
      <form
        onSubmit={handleSearchSubmit}
        role="search"
        aria-label={td('Search map destinations')}
        className="mb-5 flex flex-col gap-2.5 rounded-xl border border-line bg-surface p-3.5 lg:flex-row lg:items-center"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <input
            id="map-search-input"
            type="text"
            value={searchInput}
            onChange={(e) => {
              const val = e.target.value;
              setSearchInput(val);
              setAppliedQuery(val);
              setLivePin(null);
              if (!val.trim()) {
                setLiveResults([]);
                setLiveError('');
              }
            }}
            placeholder={td('Search place, city, state, or region (e.g. Hampi, South India, Temple)...')}
            aria-label={td('Search places on map')}
            className="h-10 w-full rounded-lg border border-line bg-surface-muted pe-9 ps-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:bg-surface focus:outline-none"
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label={td('Clear map search')}
              className="absolute top-1/2 end-2 -translate-y-1/2 rounded p-1 text-ink-subtle hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            data-testid="map-search-btn"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap"
          >
            <Search className="h-4 w-4" />
            <span>{td('Search')}</span>
          </button>

          <select
            id="map-region-filter"
            aria-label={td('Region filter')}
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="h-10 rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="all">{td('All regions')}</option>
            {uniqueRegions.map((reg) => (
              <option key={reg} value={reg}>
                {translateRegion(reg)}
              </option>
            ))}
          </select>

          <select
            id="map-category-filter"
            aria-label={td('Marker category filter')}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="all">{td('All categories')} ({formatNumber(destinations.length)})</option>
            {uniqueCategories.map((catId) => (
              <option key={catId} value={catId}>
                {translateCategoryShort(catId, getCategoryShortLabel(catId))}
              </option>
            ))}
          </select>
        </div>
      </form>

      {/* Active Search Summary, Region Breakdown Pills & Quick Matches */}
      {hasActiveFilter && (
        <div className="mb-6 space-y-3 rounded-xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="font-semibold text-ink tabular-nums">
                {formatNumber(visibleDestinations.length)} {td('matching destinations')}
              </span>
              {appliedQuery.trim() && (
                <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-ink">
                  “{appliedQuery.trim()}”
                </span>
              )}
              {visibleDestinations.length === 0 && appliedQuery.trim().length >= 2 && (
                <button
                  type="button"
                  onClick={() => void runLivePlaceSearch(appliedQuery)}
                  disabled={liveLoading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft px-3 py-1 text-xs font-medium text-accent-text hover:bg-accent hover:text-white disabled:opacity-60"
                >
                  {liveLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MapPin className="h-3.5 w-3.5" />
                  )}
                  <span>{td('Search live map (OpenStreetMap)')}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                handleClearSearch();
                setCategoryFilter('all');
              }}
              className="text-xs font-medium text-accent-text hover:underline"
            >
              {td('Reset map filters')}
            </button>
          </div>

          {/* Clickable region distribution pills */}
          {regionBreakdown.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="me-1 text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                {td('Regions')}:
              </span>
              <button
                type="button"
                onClick={() => setRegionFilter('all')}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  regionFilter === 'all'
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface-muted text-ink-muted hover:border-accent hover:text-ink'
                }`}
              >
                {td('All')} ({formatNumber(queryMatchesAllRegions.length)})
              </button>
              {regionBreakdown.map(([reg, count]) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setRegionFilter(reg)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    regionFilter === reg
                      ? 'border-accent bg-accent text-white'
                      : 'border-line bg-surface-muted text-ink-muted hover:border-accent hover:text-ink'
                  }`}
                >
                  {translateRegion(reg)} ({formatNumber(count)})
                </button>
              ))}
            </div>
          )}

          {/* Quick-pick destination chips */}
          {visibleDestinations.length > 0 && (
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pt-1">
              {visibleDestinations.slice(0, 18).map((dest) => {
                const isActive = !livePin && selected?.id === dest.id;
                return (
                  <button
                    key={dest.id}
                    type="button"
                    onClick={() => handleSelectDestination(dest)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                      isActive
                        ? 'border-accent bg-accent-soft font-semibold text-accent-text'
                        : 'border-line bg-surface-muted text-ink hover:border-accent'
                    }`}
                  >
                    <span>{td(dest.name)}</span>
                    <span className="text-[11px] text-ink-subtle">· {td(dest.state)}</span>
                  </button>
                );
              })}
              {visibleDestinations.length > 18 && (
                <span className="inline-flex items-center px-2 py-1 text-xs text-ink-subtle">
                  +{formatNumber(visibleDestinations.length - 18)} {td('more on map')}
                </span>
              )}
            </div>
          )}

          {/* Live OpenStreetMap search fallback results */}
          {liveLoading && (
            <p className="flex items-center gap-2 text-xs text-ink-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
              <span>{td('Searching OpenStreetMap for places in India...')}</span>
            </p>
          )}
          {liveError && <p className="text-xs text-ink-muted">{liveError}</p>}
          {liveResults.length > 0 && (
            <div className="space-y-1.5 border-t border-line pt-2.5">
              <div className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                {td('Live OpenStreetMap results (click to pin on map)')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {liveResults.map((place) => {
                  const isActive =
                    livePin?.latitude === place.latitude &&
                    livePin?.longitude === place.longitude &&
                    livePin?.placeName === place.placeName;
                  return (
                    <button
                      key={`${place.placeId}-${place.latitude}-${place.longitude}`}
                      type="button"
                      onClick={() => handleSelectLivePlace(place)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        isActive
                          ? 'border-gold bg-gold/15 font-semibold text-ink'
                          : 'border-line bg-surface-muted text-ink hover:border-gold'
                      }`}
                    >
                      <MapPin className="h-3 w-3 text-gold" />
                      <span>{place.placeName}</span>
                      {place.state && (
                        <span className="text-[11px] text-ink-subtle">· {place.state}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Coordinate Map Canvas */}
        <div className="lg:col-span-7">
          <div className="rounded-xl border border-line bg-surface p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-subtle">
              <span>{td('Coordinate projection (India corridor · WGS84)')}</span>
              <span className="font-mono tabular-nums">{formatNumber(visibleDestinations.length)} {td('markers shown')}</span>
            </div>

            <div className="relative mx-auto max-w-[540px] overflow-hidden rounded-lg bg-surface-muted p-2">
              <svg
                viewBox="0 0 600 680"
                className="h-auto w-full"
                role="img"
                aria-label={td('Interactive coordinate map of destinations in India')}
              >
                {/* Latitude / Longitude graticule lines */}
                {[120, 240, 360, 480, 600].map((y) => (
                  <line
                    key={`h-${y}`}
                    x1="0"
                    y1={y}
                    x2="600"
                    y2={y}
                    stroke={isDark ? '#334155' : '#e2e8f0'}
                    strokeWidth="1"
                  />
                ))}
                {[120, 240, 360, 480].map((x) => (
                  <line
                    key={`v-${x}`}
                    x1={x}
                    y1="0"
                    x2={x}
                    y2="680"
                    stroke={isDark ? '#334155' : '#e2e8f0'}
                    strokeWidth="1"
                  />
                ))}

                {/* Stylized India silhouette */}
                <path
                  d={INDIA_OUTLINE_PATH}
                  fill={isDark ? '#1e293b' : '#ffffff'}
                  stroke={isDark ? '#475569' : '#cbd5e1'}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />

                {/* Route polyline */}
                {routeStops.length >= 2 && (
                  <polyline
                    points={polylinePoints}
                    fill="none"
                    stroke="#a67c37"
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Markers */}
                {visibleDestinations.map((dest) => {
                  const { x, y } = projectIndiaCoords(dest.latitude, dest.longitude);
                  const isSelected = selected?.id === dest.id;
                  const inRoute = routeIds.includes(dest.id);
                  const dotColor = CATEGORY_DOT_COLORS[dest.category] ?? '#1b4332';

                  return (
                    <g
                      key={dest.id}
                      transform={`translate(${x}, ${y})`}
                      className="cursor-pointer"
                      onClick={() => handleSelectDestination(dest)}
                      role="button"
                      tabIndex={0}
                      aria-label={`${td(dest.name)}, ${td(dest.state)}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectDestination(dest);
                        }
                      }}
                    >
                      {(isSelected || inRoute) && (
                        <circle
                          r={isSelected ? 13 : 10}
                          fill="#a67c37"
                          opacity={isSelected ? 0.3 : 0.18}
                        />
                      )}
                      <circle
                        r={isSelected ? 7 : 4.2}
                        fill={dotColor}
                        stroke={isDark ? '#171e1b' : '#ffffff'}
                        strokeWidth={isSelected ? 2.5 : 1.2}
                      />
                      {isSelected && (
                        <text
                          x="11"
                          y="4"
                          fontSize="12"
                          fontWeight="600"
                          fill={isDark ? '#f3efe6' : '#1d221f'}
                          style={{ fontFamily: 'DM Sans, sans-serif' }}
                        >
                          {td(dest.name)}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Temporary live OpenStreetMap search pin */}
                {livePin && (() => {
                  const { x, y } = projectIndiaCoords(livePin.latitude, livePin.longitude);
                  return (
                    <g transform={`translate(${x}, ${y})`}>
                      <circle r="15" fill="#d4af6a" opacity="0.28" />
                      <circle
                        r="7.5"
                        fill="#c5a059"
                        stroke={isDark ? '#171e1b' : '#ffffff'}
                        strokeWidth="2.5"
                      />
                      <text
                        x="12"
                        y="4"
                        fontSize="12"
                        fontWeight="600"
                        fill={isDark ? '#f3efe6' : '#1d221f'}
                        style={{ fontFamily: 'DM Sans, sans-serif' }}
                      >
                        {livePin.placeName}
                      </text>
                    </g>
                  );
                })()}
              </svg>
            </div>

            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#b45309]" /> {td('Temples')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0284c7]" /> {td('Beaches & Waterfalls')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#1b4332]" /> {td('Monuments')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#9a3412]" /> {td('Forts')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#15803d]" /> {td('Hills')}
              </span>
              {livePin && (
                <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#c5a059]" /> {td('Live search pin')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right inspector & route builder */}
        <div className="space-y-6 lg:col-span-5">
          {livePin && (
            <div className="rounded-xl border border-gold/50 bg-surface p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2.5 py-0.5 text-[11px] font-medium text-ink">
                    <MapPin className="h-3 w-3 text-gold" />
                    <span>{td('Live OpenStreetMap pin')}</span>
                  </div>
                  <h2 className="mt-2 font-display text-2xl font-semibold text-ink">
                    {livePin.placeName}
                  </h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    {livePin.formattedAddress}
                  </p>
                </div>
                <span className="font-mono text-xs text-ink-subtle tabular-nums">
                  {livePin.latitude.toFixed(2)}°N, {livePin.longitude.toFixed(2)}°E
                </span>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <a
                  href={`https://www.openstreetmap.org/?mlat=${livePin.latitude}&mlon=${livePin.longitude}#map=13/${livePin.latitude}/${livePin.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
                >
                  <span>{td('Open in OpenStreetMap')}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </a>
                <button
                  type="button"
                  onClick={() => setLivePin(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
                >
                  <span>{td('Back to catalog pins')}</span>
                </button>
              </div>

              <div className="mt-6 border-t border-line pt-4">
                <h3 className="text-xs font-semibold text-ink">{td('Nearest curated destinations (air distance)')}</h3>
                <ul className="mt-2.5 space-y-2 text-sm">
                  {nearest.map(({ destination: near, distanceKm }) => (
                    <li key={near.id} className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => handleSelectDestination(near)}
                        className="font-medium text-ink hover:text-accent"
                      >
                        {td(near.name)} <span className="text-xs text-ink-subtle">· {td(near.state)}</span>
                      </button>
                      <span className="font-mono text-xs text-ink-subtle tabular-nums">
                        ~{formatDistanceKm(distanceKm)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {selected && (
            <div className="rounded-xl border border-line bg-surface p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-ink-muted">
                    {td(selected.city)}, {td(selected.state)} · {translateCategoryShort(selected.category, getCategoryShortLabel(selected.category))}
                  </div>
                  <h2 className="mt-1 font-display text-2xl font-semibold text-ink">
                    {td(selected.name)}
                  </h2>
                </div>
                <span className="font-mono text-xs text-ink-subtle tabular-nums">
                  {selected.latitude.toFixed(2)}°N, {selected.longitude.toFixed(2)}°E
                </span>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                {td(selected.shortDescription)}
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                <Link
                  to={`/destinations/${selected.slug}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
                >
                  <span>{td('Open Destination')}</span>
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </Link>
                <button
                  type="button"
                  onClick={() => toggleStop(selected.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
                >
                  <Plus className="h-4 w-4" />
                  <span>{routeIds.includes(selected.id) ? td('Remove from Route') : td('Add to Route')}</span>
                </button>
              </div>

              <div className="mt-6 border-t border-line pt-4">
                <h3 className="text-xs font-semibold text-ink">{td('Nearest destinations (air distance)')}</h3>
                <ul className="mt-2.5 space-y-2 text-sm">
                  {nearest.map(({ destination: near, distanceKm }) => (
                    <li key={near.id} className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setSelectedId(near.id)}
                        className="font-medium text-ink hover:text-accent"
                      >
                        {td(near.name)}
                      </button>
                      <span className="font-mono text-xs text-ink-subtle tabular-nums">
                        ~{formatDistanceKm(distanceKm)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Route Distance Calculator */}
          <div className="rounded-xl border border-line bg-surface p-6">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                <Route className="h-4 w-4 text-accent" />
                <span>{td('Quick air-distance visualizer')}</span>
              </h3>
              <span className="font-mono text-sm font-medium text-ink tabular-nums">
                ~{formatDistanceKm(routeTotalKm)}
              </span>
            </div>
            <p className="mt-1 text-xs text-ink-subtle">
              {td('Straight-line air distance across selected stops. For live road distances & ETAs, open Plan Your Journey.')}
            </p>

            {routeStops.length === 0 ? (
              <p className="mt-4 text-sm text-ink-muted">{td('Select markers on the map to build a route.')}</p>
            ) : (
              <ol className="mt-4 space-y-2">
                {routeStops.map((stop, idx) => (
                  <li
                    key={stop.id}
                    className="flex items-center justify-between rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectDestination(stop)}
                      className="flex items-center gap-2 text-left text-ink hover:text-accent"
                    >
                      <span className="font-mono text-xs text-ink-subtle tabular-nums">{formatNumber(idx + 1)}.</span>
                      <span className="font-medium">{td(stop.name)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleStop(stop.id)}
                      aria-label={`${td('Remove from Route')}: ${td(stop.name)}`}
                      className="rounded p-1 text-ink-subtle hover:bg-surface hover:text-ink"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
