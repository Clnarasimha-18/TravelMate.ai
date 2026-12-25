import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Route, Trash2, Plus } from 'lucide-react';
import { useAppState } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { useLanguage } from '../i18n/LanguageContext';
import { getCategoryShortLabel } from '../../config/appConfig';
import {
  INDIA_OUTLINE_PATH,
  computeRouteDistanceKm,
  findNearestDestinations,
  projectIndiaCoords,
} from './geo';
import type { Destination } from '../../types/domain';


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
  const { tx, td, translateCategoryShort, formatDistanceKm, formatNumber } = useLanguage();
  const [searchParams] = useSearchParams();
  const initialFocus = searchParams.get('focus');

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string>(
    initialFocus && destinations.some((d) => d.id === initialFocus)
      ? initialFocus
      : destinations[0]?.id ?? '',
  );
  const [routeIds, setRouteIds] = useState<string[]>(['tirumala-temple', 'charminar', 'hampi']);

  const visibleDestinations = useMemo(() => {
    if (categoryFilter === 'all') return destinations;
    return destinations.filter((d) => d.category === categoryFilter);
  }, [destinations, categoryFilter]);

  const selected =
    destinations.find((d) => d.id === selectedId) ?? visibleDestinations[0] ?? destinations[0];

  const routeStops = useMemo(
    () =>
      routeIds
        .map((id) => destinations.find((d) => d.id === id))
        .filter((d): d is Destination => Boolean(d)),
    [routeIds, destinations],
  );

  const routeTotalKm = useMemo(() => computeRouteDistanceKm(routeStops), [routeStops]);

  const nearest = useMemo(
    () => (selected ? findNearestDestinations(selected, destinations, 3) : []),
    [selected, destinations],
  );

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

  const isDark = resolvedTheme === 'dark';

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {tx('mapTitle')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted sm:text-base">
            {tx('mapSubtitle')} ({formatNumber(destinations.length)})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/journey"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-medium text-white hover:bg-accent-hover whitespace-nowrap"
          >
            <Route className="h-4 w-4" />
            <span>{td('Live Google Maps Route Planner')}</span>
          </Link>
          <select
            id="map-category-filter"
            aria-label={td('Marker category filter')}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="all">{td('All categories')} ({formatNumber(destinations.length)})</option>
            {uniqueCategories.map((catId) => (
              <option key={catId} value={catId}>
                {translateCategoryShort(catId, getCategoryShortLabel(catId))}
              </option>
            ))}
          </select>
        </div>
      </div>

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
                      onClick={() => setSelectedId(dest.id)}
                      role="button"
                      tabIndex={0}
                      aria-label={`${td(dest.name)}, ${td(dest.state)}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedId(dest.id);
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
            </div>
          </div>
        </div>

        {/* Right inspector & route builder */}
        <div className="space-y-6 lg:col-span-5">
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
                      onClick={() => setSelectedId(stop.id)}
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
