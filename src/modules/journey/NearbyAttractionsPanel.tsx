import { useState } from 'react';
import { APIProvider, useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Plus, Search, Compass, Utensils, Trees, Landmark, Sparkles } from 'lucide-react';
import type { Destination, JourneyStop } from '../../types/domain';
import { findNearestDestinations } from '../map/geo';
import { getCategoryShortLabel } from '../../config/appConfig';
import { destinationToStop } from './journeyLogic';
import { useLanguage } from '../i18n/LanguageContext';

interface NearbyAttractionsPanelProps {
  anchor: JourneyStop;
  catalog: Destination[];
  existingIds: Set<string>;
  onAddStop: (stop: JourneyStop) => void;
}

type PlaceCategoryTab = 'tourist_attraction' | 'hindu_temple' | 'park' | 'restaurant';

interface GoogleNearbyItem {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
}

const TABS: Array<{ id: PlaceCategoryTab; label: string; icon: typeof Landmark }> = [
  { id: 'tourist_attraction', label: 'Attractions', icon: Compass },
  { id: 'hindu_temple', label: 'Temples', icon: Landmark },
  { id: 'park', label: 'Nature', icon: Trees },
  { id: 'restaurant', label: 'Food Stops', icon: Utensils },
];

function GoogleNearbySearcher({
  anchor,
  existingIds,
  onAddStop,
}: {
  anchor: JourneyStop;
  existingIds: Set<string>;
  onAddStop: (stop: JourneyStop) => void;
}) {
  const { td } = useLanguage();
  const placesLib = useMapsLibrary('places');
  const [activeTab, setActiveTab] = useState<PlaceCategoryTab>('tourist_attraction');
  const [results, setResults] = useState<GoogleNearbyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const runSearch = async (type: PlaceCategoryTab) => {
    setActiveTab(type);
    if (!placesLib) {
      setError('Places library is still loading. Please try again in a moment.');
      return;
    }
    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const { places } = await placesLib.Place.searchNearby({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating'],
        locationRestriction: {
          center: { lat: anchor.lat, lng: anchor.lng },
          radius: 15000,
        },
        includedPrimaryTypes: [type],
        maxResultCount: 6,
      });

      const mapped: GoogleNearbyItem[] = (places ?? [])
        .filter((p) => p.location && p.displayName)
        .map((p) => ({
          id: `gplace-${p.id}`,
          name: p.displayName ?? 'Unnamed Place',
          address: p.formattedAddress ?? `${anchor.city}, ${anchor.state}`,
          lat: typeof p.location!.lat === 'function' ? p.location!.lat() : (p.location!.lat as unknown as number),
          lng: typeof p.location!.lng === 'function' ? p.location!.lng() : (p.location!.lng as unknown as number),
          rating: p.rating ?? undefined,
        }));
      setResults(mapped);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch nearby places.';
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setError(msg);
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-line bg-surface-muted/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Sparkles className="h-3.5 w-3.5 text-accent" />
          <span>{td('Live Google Places within 15 km of')} {td(anchor.name)}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id && hasSearched;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => void runSearch(t.id)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{td(t.label)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {!hasSearched && (
        <p className="mt-2.5 text-xs text-ink-subtle">
          {td('Select a category above to query live Google Places around')} {td(anchor.name)}.
        </p>
      )}

      {loading && <p className="mt-3 text-xs text-ink-muted">{td('Searching Google Places…')}</p>}

      {error && (
        <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">
          {td('Nearby Google Places request could not complete')}: {td(error)}
        </p>
      )}

      {hasSearched && !loading && !error && results.length === 0 && (
        <p className="mt-3 text-xs text-ink-subtle">{td('No places found for this category within 15 km.')}</p>
      )}

      {results.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {results.map((item) => {
            const added = existingIds.has(item.id);
            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-line bg-surface p-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-ink">{td(item.name)}</div>
                  <div className="mt-0.5 truncate text-[11px] text-ink-subtle">
                    {td(item.address)}
                    {item.rating ? ` · ★ ${item.rating.toFixed(1)}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={added}
                  onClick={() =>
                    onAddStop({
                      id: item.id,
                      name: item.name,
                      city: anchor.city,
                      state: anchor.state,
                      lat: item.lat,
                      lng: item.lng,
                      isMandatory: false,
                      isCustom: true,
                      notes: `Added from Google Places near ${anchor.name}`,
                    })
                  }
                  className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    added
                      ? 'bg-surface-muted text-ink-subtle cursor-default'
                      : 'bg-accent text-white hover:bg-accent-hover'
                  }`}
                >
                  <Plus className="h-3 w-3" />
                  <span>{added ? td('Added') : td('Add')}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function NearbyAttractionsPanel({
  anchor,
  catalog,
  existingIds,
  onAddStop,
}: NearbyAttractionsPanelProps) {
  const { td, languageCode, translateCategoryShort, formatDistanceKm } = useLanguage();
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  const anchorAsDest: Destination = catalog.find((d) => d.id === anchor.destinationId) ?? {
    id: anchor.id,
    slug: anchor.id,
    name: anchor.name,
    country: 'India',
    state: anchor.state,
    city: anchor.city,
    region: 'South India',
    category: 'attractions',
    type: 'Heritage',
    shortDescription: '',
    description: '',
    latitude: anchor.lat,
    longitude: anchor.lng,
    popularityScore: 0,
    isFeatured: false,
    isTrending: false,
    isHiddenGem: false,
    galleryUrls: [],
    attractions: [],
    nearbyIds: [],
    travelTips: [],
    tags: [],
    visitingInfo: { bestSeason: '', idealDuration: '', openingNote: '', entryFeeNote: '', officialSourceLabel: '' },
    verificationStatus: 'verified-overview',
  };

  const nearbyCatalog = findNearestDestinations(anchorAsDest, catalog, 6).filter(
    (entry) => entry.distanceKm <= 220,
  );

  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-ink">
            {td('Nearby recommendations around')} {td(anchor.name)}
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            {td('Curated stops from the TravelMate catalog (straight-line distance) plus optional live Google Places lookup.')}
          </p>
        </div>
        <Search className="h-4 w-4 text-ink-subtle" />
      </div>

      {nearbyCatalog.length > 0 ? (
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {nearbyCatalog.map(({ destination, distanceKm }) => {
            const added = existingIds.has(destination.id) || existingIds.has(`stop-${destination.id}`);
            return (
              <div
                key={destination.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-line bg-canvas p-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{td(destination.name)}</span>
                    <span className="shrink-0 font-mono text-[11px] text-ink-subtle tabular-nums">
                      ~{formatDistanceKm(Math.round(distanceKm))}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-muted">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{td(destination.city)}, {td(destination.state)} · {translateCategoryShort(destination.category, getCategoryShortLabel(destination.category))}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={added}
                  onClick={() => onAddStop(destinationToStop(destination, false))}
                  className={`inline-flex w-full items-center justify-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    added
                      ? 'bg-surface-muted text-ink-subtle cursor-default'
                      : 'border border-accent text-accent hover:bg-accent hover:text-white'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{added ? td('In route') : td('Add to route')}</span>
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-3 text-xs text-ink-subtle">{td('No catalog destinations found within 220 km of this stop.')}</p>
      )}

      {apiKey && (
        <APIProvider apiKey={apiKey} language={languageCode} region="IN">
          <GoogleNearbySearcher anchor={anchor} existingIds={existingIds} onAddStop={onAddStop} />
        </APIProvider>
      )}
    </section>
  );
}
