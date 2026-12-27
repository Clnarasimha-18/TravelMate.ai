import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  Box,
  Clock,
  Compass,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Navigation,
  Route,
  Ticket,
  X,
} from 'lucide-react';
import { getCategoryLabel } from '../../config/appConfig';
import type { Attraction, Destination } from '../../types/domain';
import { useLanguage } from '../../modules/i18n/LanguageContext';
import { Attraction3DCard } from './Attraction3DCard';
import {
  formatRouteDuration,
  getGoogleMapsDirectionsUrl,
  getTransportModeLabel,
  haversineDistanceKm,
  isApproximateAttraction,
  isDerivedAttraction,
  resolveLocalizedField,
  type AttractionRouteData,
  type AttractionTransportMode,
} from '../../modules/attractions/attractionsLogic';

interface AttractionAutoInfo {
  imageUrl?: string | null;
  shortDescription?: string | null;
  description?: string | null;
  sourceUrl?: string | null;
}

const ATTR_INFO_CACHE_PREFIX = 'tm_attr_info_v1_';

function readAttrInfoCache(destId: string): Record<string, AttractionAutoInfo> {
  try {
    const raw = localStorage.getItem(`${ATTR_INFO_CACHE_PREFIX}${destId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, AttractionAutoInfo>) : {};
  } catch {
    return {};
  }
}

function writeAttrInfoCache(destId: string, map: Record<string, AttractionAutoInfo>) {
  try {
    localStorage.setItem(`${ATTR_INFO_CACHE_PREFIX}${destId}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota
  }
}

interface DestinationAttractionsSectionProps {
  destination: Destination;
  attractions: Attraction[];
  loading: boolean;
  selectedAttractionId: string | null;
  transportMode: AttractionTransportMode;
  routesByAttractionId: Record<string, AttractionRouteData>;
  onSelectAttraction: (attraction: Attraction) => void;
  onViewOnMap: (attraction: Attraction) => void;
  onGetDirections: (attraction: Attraction) => void;
}

export function DestinationAttractionsSection({
  destination,
  attractions,
  loading,
  selectedAttractionId,
  transportMode,
  routesByAttractionId,
  onSelectAttraction,
  onViewOnMap,
  onGetDirections,
}: DestinationAttractionsSectionProps) {
  const { td, languageCode, translateCategoryShort, formatDistanceKm, formatNumber } =
    useLanguage();

  const [autoInfoById, setAutoInfoById] = useState<Record<string, AttractionAutoInfo>>(() =>
    readAttrInfoCache(destination.id),
  );
  const [viewer3DAttraction, setViewer3DAttraction] = useState<Attraction | null>(null);

  // Automatically fetch unique free HD photos & Wikipedia info for attractions without a curated photo
  useEffect(() => {
    const cached = readAttrInfoCache(destination.id);
    setAutoInfoById(cached);
    const missing = attractions.filter((a) => !a.imageUrl && !(a.id in cached));
    if (missing.length === 0) return;

    let active = true;
    (async () => {
      const next = { ...cached };
      for (const attr of missing.slice(0, 8)) {
        if (!active) return;
        try {
          const resp = await fetch(
            `/api/place-info?name=${encodeURIComponent(attr.name)}&city=${encodeURIComponent(destination.city)}&state=${encodeURIComponent(destination.state)}`,
          );
          if (resp.ok) {
            const data = (await resp.json()) as AttractionAutoInfo;
            next[attr.id] = {
              imageUrl: data.imageUrl ?? null,
              shortDescription: data.shortDescription ?? null,
              description: data.description ?? null,
              sourceUrl: data.sourceUrl ?? null,
            };
            if (active) {
              setAutoInfoById({ ...next });
              writeAttrInfoCache(destination.id, next);
            }
          }
        } catch {
          // Skip transient lookup errors gracefully
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [destination.id, destination.city, destination.state, attractions.length]);

  const localizedMainName = resolveLocalizedField(
    destination.translations,
    languageCode,
    'name',
    destination.name,
  );

  const active3DInfo = viewer3DAttraction ? autoInfoById[viewer3DAttraction.id] : undefined;
  const active3DImage = viewer3DAttraction
    ? viewer3DAttraction.imageUrl || active3DInfo?.imageUrl || undefined
    : undefined;

  return (
    <section
      className="rounded-xl border border-line bg-surface p-6"
      aria-label={td('Key attractions')}
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">
            {td('Key attractions')}
            {attractions.length > 0 ? ` (${formatNumber(attractions.length)})` : ''}
          </h2>
          {attractions.length > 0 && (
            <p className="mt-1 text-xs text-ink-muted">
              {td(
                'Click any attraction card to highlight its marker and route from',
              )}{' '}
              {td(localizedMainName)}, {td('or open its interactive 3D HD view.')}
            </p>
          )}
        </div>
      </div>

      {loading && (
        <p className="mt-4 text-xs text-ink-subtle">{td('Loading linked attractions...')}</p>
      )}

      {!loading && attractions.length > 0 ? (
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {attractions.map((attr, idx) => {
            const autoInfo = autoInfoById[attr.id];
            const effectiveImage = attr.imageUrl || autoInfo?.imageUrl || undefined;
            const effectiveShort =
              !isDerivedAttraction(attr) || !autoInfo?.shortDescription
                ? attr.shortDescription
                : autoInfo.shortDescription;

            const localizedName = resolveLocalizedField(
              attr.translations,
              languageCode,
              'name',
              attr.name,
            );
            const localizedShort = resolveLocalizedField(
              attr.translations,
              languageCode,
              'shortDescription',
              effectiveShort,
            );
            const localizedLocation = resolveLocalizedField(
              attr.translations,
              languageCode,
              'locationName',
              attr.locationName || attr.city,
            );
            const straightLineKm = haversineDistanceKm(
              destination.latitude,
              destination.longitude,
              attr.latitude,
              attr.longitude,
            );
            const route = routesByAttractionId[attr.id];
            const isSelected = selectedAttractionId === attr.id;
            const hasLiveRoad =
              route?.source === 'google-routes' && route.distanceMeters !== null;
            const durationText = hasLiveRoad ? formatRouteDuration(route.durationMillis) : '';
            const derived = isDerivedAttraction(attr);
            const approx = isApproximateAttraction(attr);
            const externalDirectionsUrl = approx
              ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
                  `${destination.latitude},${destination.longitude}`,
                )}&destination=${encodeURIComponent(
                  `${attr.name}, ${destination.city}, ${destination.state}`,
                )}&travelmode=${transportMode.toLowerCase()}`
              : getGoogleMapsDirectionsUrl(
                  { lat: destination.latitude, lng: destination.longitude },
                  { lat: attr.latitude, lng: attr.longitude },
                  transportMode,
                );

            return (
              <article
                key={attr.id}
                onClick={() => onSelectAttraction(attr)}
                className={`flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-canvas transition-all ${
                  isSelected
                    ? 'border-rose-500 shadow-md ring-2 ring-rose-500/20'
                    : 'border-line hover:border-gold/60'
                }`}
              >
                {effectiveImage ? (
                  <div className="relative h-40 w-full overflow-hidden bg-surface-muted">
                    <img
                      src={effectiveImage}
                      alt={td(localizedName)}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                    />
                    <span
                      className={`absolute top-2.5 left-2.5 flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white text-[11px] font-bold text-white shadow ${
                        isSelected ? 'bg-rose-600' : 'bg-amber-600'
                      }`}
                    >
                      {formatNumber(idx + 1)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewer3DAttraction(attr);
                      }}
                      className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full border border-gold/60 bg-black/70 px-2.5 py-1 text-[10px] font-semibold text-gold backdrop-blur-sm hover:bg-black/90"
                    >
                      <Box className="h-3 w-3" />
                      <span>3D HD</span>
                    </button>
                  </div>
                ) : !derived ? (
                  <div className="relative h-40 w-full overflow-hidden bg-surface-muted">
                    <div className="flex h-full items-center justify-center text-ink-subtle">
                      <ImageIcon className="h-7 w-7 opacity-50" />
                    </div>
                    <span
                      className={`absolute top-2.5 left-2.5 flex h-6.5 w-6.5 items-center justify-center rounded-full border border-white text-[11px] font-bold text-white shadow ${
                        isSelected ? 'bg-rose-600' : 'bg-amber-600'
                      }`}
                    >
                      {formatNumber(idx + 1)}
                    </span>
                  </div>
                ) : null}

                <div className="flex flex-1 flex-col p-4">
                  {derived && !effectiveImage ? (
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-sm ${
                          isSelected ? 'bg-rose-600' : 'bg-amber-600'
                        }`}
                      >
                        {formatNumber(idx + 1)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-base font-semibold text-ink">
                          {td(localizedName)}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-ink-muted">
                          {approx
                            ? td('Connected near main destination (approx. pin)')
                            : td('Connected via OpenStreetMap')}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="text-[11px] font-medium text-gold">
                        {translateCategoryShort(attr.category, getCategoryLabel(attr.category))}
                      </div>
                      <h3 className="mt-1 font-display text-base font-semibold text-ink">
                        {td(localizedName)}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                        {td(localizedShort)}
                      </p>
                    </>
                  )}

                  <div className="mt-3 space-y-1.5 border-t border-line/70 pt-3 text-[11px] text-ink-muted">
                    <div className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-text" />
                      <span className="min-w-0 truncate">{td(localizedLocation)}</span>
                    </div>

                    <div className="flex items-start gap-1.5 tabular-nums">
                      <Compass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                      {hasLiveRoad ? (
                        <span className="font-medium text-emerald-700 dark:text-emerald-300">
                          {td(getTransportModeLabel(route.transportMode))}:{' '}
                          {formatDistanceKm(route.distanceMeters! / 1000)}
                          {durationText ? ` · ${durationText}` : ''}
                        </span>
                      ) : route?.status === 'loading' ? (
                        <span className="text-ink-subtle">{td('Loading road route...')}</span>
                      ) : approx ? (
                        <span>{td('Approximate area near main location')}</span>
                      ) : (
                        <span>
                          {td('Straight-line')}: ~{formatDistanceKm(straightLineKm)}
                        </span>
                      )}
                    </div>

                    {attr.bestVisitingTime && (
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                        <span>{td(attr.bestVisitingTime)}</span>
                      </div>
                    )}

                    {attr.entryFeeNote && (
                      <div className="flex items-center gap-1.5">
                        <Ticket className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                        <span>{td(attr.entryFeeNote)}</span>
                      </div>
                    )}
                  </div>

                  <div
                    className="mt-4 flex flex-wrap gap-2 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setViewer3DAttraction(attr)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gold/50 bg-gold/10 px-2.5 py-1.5 text-[11px] font-medium text-ink hover:bg-gold/20"
                    >
                      <Box className="h-3 w-3 text-gold" />
                      {td('3D View')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onViewOnMap(attr)}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-accent hover:text-accent-text"
                    >
                      <MapPin className="h-3 w-3" />
                      {td('View on map')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onGetDirections(attr)}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-accent-hover"
                    >
                      <Navigation className="h-3 w-3" />
                      {td('Show route')}
                    </button>
                    <a
                      href={externalDirectionsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink-muted hover:border-gold hover:text-ink"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {td('Directions')}
                    </a>
                    <Link
                      to={`/journey?add=${encodeURIComponent(destination.id)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink-muted hover:text-ink"
                    >
                      <Route className="h-3 w-3" />
                      {td('Add to itinerary')}
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        !loading &&
        destination.attractions.length > 0 && (
          <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {destination.attractions.map((attr) => (
              <li
                key={attr}
                className="rounded-lg border border-line bg-surface-muted px-3.5 py-2.5 text-sm text-ink"
              >
                {td(attr)}
              </li>
            ))}
          </ul>
        )
      )}

      {/* Interactive 3D HD Attraction Modal */}
      {viewer3DAttraction &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            onClick={() => setViewer3DAttraction(null)}
          >
            <div
              className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gold/40 bg-surface p-5 shadow-2xl sm:p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setViewer3DAttraction(null)}
                aria-label={td('Close 3D view')}
                className="absolute top-4 right-4 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-canvas text-ink-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
              <h3 className="pr-10 font-display text-xl font-semibold text-ink">
                {td(viewer3DAttraction.name)}
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                {td(localizedMainName)} · {td(destination.city)}, {td(destination.state)}
              </p>

              <div className="mt-4">
                <Attraction3DCard
                  name={viewer3DAttraction.name}
                  mainDestinationName={destination.name}
                  city={viewer3DAttraction.city || destination.city}
                  state={viewer3DAttraction.state || destination.state}
                  country={viewer3DAttraction.country || destination.country}
                  categoryLabel={getCategoryLabel(viewer3DAttraction.category)}
                  latitude={viewer3DAttraction.latitude}
                  longitude={viewer3DAttraction.longitude}
                  mainLatitude={destination.latitude}
                  mainLongitude={destination.longitude}
                  imageUrl={active3DImage}
                />
              </div>

              {(active3DInfo?.description || viewer3DAttraction.description) && (
                <p className="mt-4 text-xs leading-relaxed text-ink-muted sm:text-sm">
                  {active3DInfo?.description || viewer3DAttraction.description}
                </p>
              )}

              {active3DInfo?.sourceUrl && (
                <a
                  href={active3DInfo.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent-text hover:underline"
                >
                  <span>{td('Read full reference on Wikipedia')}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}
