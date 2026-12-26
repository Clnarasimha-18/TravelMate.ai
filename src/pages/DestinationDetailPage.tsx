import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Heart,
  MapPin,
  Maximize2,
  Plus,
  Check,
  Share2,
  Sparkles,
  Navigation,
  Route,
  X,
} from 'lucide-react';
import { getCategoryLabel } from '../config/appConfig';
import { useAppState } from '../modules/auth/AuthContext';
import { useLanguage } from '../modules/i18n/LanguageContext';
import { useNavigationHistory } from '../modules/navigation/NavigationHistoryContext';
import { findNearestDestinations } from '../modules/map/geo';
import { fetchDestinationSuggestionsApi } from '../modules/planner/plannerService';
import { DestinationMedia } from '../components/ui/DestinationMedia';
import { DestinationCard } from '../components/ui/DestinationCard';
import { DestinationLocationMap } from '../components/ui/DestinationLocationMap';
import { DestinationHubMap } from '../components/ui/DestinationHubMap';
import { DestinationAttractionsSection } from '../components/ui/DestinationAttractionsSection';
import { WeatherForecastCard } from '../modules/weather/WeatherForecastCard';
import { EmptyState } from '../components/ui/EmptyState';
import {
  fetchGeocodedAttractionCoords,
  fetchPublishedAttractionsForDestination,
} from '../modules/attractions/attractionsService';
import {
  buildCombinedDestinationAttractions,
  resolveLocalizedField,
  type AttractionRouteData,
  type AttractionTransportMode,
  type GeocodedAttractionCoord,
} from '../modules/attractions/attractionsLogic';
import type { Attraction } from '../types/domain';

export function DestinationDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const {
    destinations,
    isFavourite,
    toggleFavourite,
    addDestinationToTrip,
  } = useAppState();
  const { backTarget, goBack } = useNavigationHistory();
  const {
    t,
    td,
    languageCode,
    aiLanguageLabel,
    translateRegion,
    translateType,
    translateSeason,
    translateCategoryShort,
    formatDistanceKm,
    formatNumber,
  } = useLanguage();
  const backButtonLabel = t('backTo', { label: td(backTarget.label || t('explore')) });

  const destination = destinations.find((d) => d.slug === slug || d.id === slug);

  const [addedToTrip, setAddedToTrip] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string>('');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [linkedAttractions, setLinkedAttractions] = useState<Attraction[]>([]);
  const [geocodedCoords, setGeocodedCoords] = useState<Record<string, GeocodedAttractionCoord | null>>({});
  const [attractionsLoading, setAttractionsLoading] = useState(false);
  const [selectedAttractionId, setSelectedAttractionId] = useState<string | null>(null);
  const [transportMode, setTransportMode] = useState<AttractionTransportMode>('DRIVING');
  const [fitAllToken, setFitAllToken] = useState(0);
  const [routesByAttractionId, setRoutesByAttractionId] = useState<
    Record<string, AttractionRouteData>
  >({});
  const mapSectionRef = useRef<HTMLDivElement>(null);
  const [photoMetaState, setPhotoMetaState] = useState<{
    slug: string | undefined;
    url: string;
    attribution: string | null;
    isRepresentative: boolean;
  } | null>(null);

  const photoMeta = photoMetaState && photoMetaState.slug === slug ? photoMetaState : null;

  useEffect(() => {
    if (!destination) {
      setLinkedAttractions([]);
      setGeocodedCoords({});
      return;
    }
    let active = true;
    setAttractionsLoading(true);
    setSelectedAttractionId(null);
    setRoutesByAttractionId({});
    setGeocodedCoords({});
    fetchPublishedAttractionsForDestination(destination.id)
      .then((items) => {
        if (!active) return;
        setLinkedAttractions(items);
        const existingNames = new Set(items.map((i) => i.name.toLowerCase().trim()));
        const toGeocode = (destination.attractions ?? []).filter(
          (name) => name.trim() && !existingNames.has(name.toLowerCase().trim()),
        );
        if (toGeocode.length > 0) {
          void fetchGeocodedAttractionCoords(destination, toGeocode).then((resolved) => {
            if (!active) return;
            setGeocodedCoords(resolved);
          });
        }
      })
      .catch(() => {
        if (!active) return;
        setLinkedAttractions([]);
      })
      .finally(() => {
        if (!active) return;
        setAttractionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [destination?.id]);

  const combinedAttractions = useMemo(() => {
    if (!destination) return [];
    return buildCombinedDestinationAttractions(destination, linkedAttractions, geocodedCoords);
  }, [destination, linkedAttractions, geocodedCoords]);

  const scrollToMap = () => {
    mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePhotoMeta = useCallback(
    (meta: { url: string; attribution: string | null; isRepresentative: boolean }) => {
      setPhotoMetaState({ slug, ...meta });
    },
    [slug],
  );

  const galleryItems = useMemo(() => {
    if (!destination) return [];
    const seen = new Set<string>();
    const list: Array<{ url: string; label: string }> = [];
    const pushUnique = (url: string | undefined, label: string) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      list.push({ url, label });
    };
    pushUnique(
      photoMeta?.url,
      photoMeta?.attribution ?? 'HD photograph',
    );
    pushUnique(destination.imageUrl, 'Curated HD photograph');
    for (const url of destination.galleryUrls ?? []) {
      pushUnique(url, 'Gallery photograph');
    }
    return list;
  }, [destination, photoMeta]);

  useEffect(() => {
    setLightboxOpen(false);
    setActivePhotoIndex(0);
    setLinkCopied(false);
  }, [slug]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === 'ArrowRight' && galleryItems.length > 1) {
        setActivePhotoIndex((i) => (i + 1) % galleryItems.length);
      } else if (e.key === 'ArrowLeft' && galleryItems.length > 1) {
        setActivePhotoIndex((i) => (i - 1 + galleryItems.length) % galleryItems.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, galleryItems.length]);

  if (!destination) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
        <EmptyState
          title={td('Destination not found')}
          description={td('This destination may have been removed or renamed in the catalog.')}
          action={
            <button
              type="button"
              onClick={goBack}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
            >
              {backButtonLabel}
            </button>
          }
        />
      </div>
    );
  }

  const fav = isFavourite(destination.id);
  const nearest = findNearestDestinations(destination, destinations, 3);

  const handleAddTrip = () => {
    addDestinationToTrip(destination.id);
    setAddedToTrip(true);
    window.setTimeout(() => setAddedToTrip(false), 3000);
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      setLinkCopied(false);
    }
  };

  const handleLoadAiSuggestions = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const reply = await fetchDestinationSuggestionsApi({
        name: destination.name,
        state: destination.state,
        city: destination.city,
        category: getCategoryLabel(destination.category),
        language: aiLanguageLabel,
      });
      setAiSuggestions(reply);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to load AI suggestions.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Breadcrumb back */}
      <button
        type="button"
        onClick={goBack}
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        <span>{backButtonLabel}</span>
      </button>

      {/* Header */}
      <div className="mb-8 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span>{td(destination.city)}</span>
            {destination.district && (
              <>
                <span aria-hidden="true">·</span>
                <span>{td(`${destination.district} District`)}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{td(destination.state)}</span>
            <span aria-hidden="true">·</span>
            <span>{translateCategoryShort(destination.category, getCategoryLabel(destination.category))}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {destination.latitude.toFixed(4)}°N, {destination.longitude.toFixed(4)}°E
            </span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl lg:text-5xl [text-wrap:balance]">
            {td(resolveLocalizedField(destination.translations, languageCode, 'name', destination.name))}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-muted">
            {td(resolveLocalizedField(destination.translations, languageCode, 'shortDescription', destination.shortDescription))}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleShare}
            aria-label={linkCopied ? td('Destination link copied') : td('Copy share link')}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            {linkCopied ? <Check className="h-4 w-4 text-accent-text" /> : <Share2 className="h-4 w-4" />}
            <span>{linkCopied ? td('Link copied') : td('Share')}</span>
          </button>

          <button
            type="button"
            onClick={() => toggleFavourite(destination.id)}
            className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors ${
              fav
                ? 'border-accent bg-accent-soft text-accent-text'
                : 'border-line bg-surface text-ink hover:bg-surface-muted'
            }`}
          >
            <Heart className={`h-4 w-4 ${fav ? 'fill-current' : ''}`} />
            <span>{fav ? td('Saved') : td('Favourite')}</span>
          </button>

          <button
            type="button"
            onClick={handleAddTrip}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            {addedToTrip ? <Check className="h-4 w-4 text-accent-text" /> : <Plus className="h-4 w-4" />}
            <span>{addedToTrip ? td('Added to Trip') : td('Save to Trip')}</span>
          </button>

          <Link
            to={`/journey?add=${encodeURIComponent(destination.id)}`}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
          >
            <Route className="h-4 w-4" />
            <span>{td('Add to Journey')}</span>
          </Link>
        </div>
      </div>

      {/* Widescreen HD Photography Hero + Optional Multi-Photo Strip */}
      <figure>
        <div className="relative h-[360px] w-full overflow-hidden rounded-2xl border border-line bg-surface-muted sm:h-[480px] lg:h-[540px]">
          <DestinationMedia
            destination={destination}
            loading="eager"
            onPhotoMeta={handlePhotoMeta}
          />
          <button
            type="button"
            onClick={() => {
              setActivePhotoIndex(0);
              setLightboxOpen(true);
            }}
            aria-label={`${td('Open full HD photograph')}: ${td(destination.name)}`}
            className="absolute right-4 bottom-4 inline-flex items-center gap-1.5 rounded-lg bg-black/65 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/85"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>
              {galleryItems.length > 1
                ? `${td('View Gallery')} (${formatNumber(galleryItems.length)})`
                : td('View Full HD')}
            </span>
          </button>
        </div>
        {galleryItems.length > 1 && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1" aria-label={td('Destination photo gallery')}>
            {galleryItems.map((item, idx) => (
              <button
                key={item.url}
                type="button"
                onClick={() => {
                  setActivePhotoIndex(idx);
                  setLightboxOpen(true);
                }}
                aria-label={`${td('View photo')} ${formatNumber(idx + 1)} / ${formatNumber(galleryItems.length)}`}
                className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border transition-colors ${
                  idx === activePhotoIndex ? 'border-accent' : 'border-line hover:border-gold'
                }`}
              >
                <img
                  src={item.url}
                  alt={td(item.label)}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}
        {photoMeta?.attribution && (
          <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-subtle">
            <span>{td(photoMeta.attribution)}</span>
            <span>{photoMeta.isRepresentative ? td('Representative scenery') : td('Exact destination photograph')}</span>
          </figcaption>
        )}
      </figure>

      {/* Quick factual strip */}
      <div className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-line bg-surface p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Calendar className="h-3.5 w-3.5" /> {td('Best visiting season')}
          </div>
          <div className="mt-1 font-display text-sm font-semibold text-ink">
            {translateSeason(destination.visitingInfo.bestSeason)}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Clock className="h-3.5 w-3.5" /> {td('Suggested duration')}
          </div>
          <div className="mt-1 font-display text-sm font-semibold text-ink">
            {td(destination.visitingInfo.idealDuration)}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <MapPin className="h-3.5 w-3.5" /> {td('Region & type')}
          </div>
          <div className="mt-1 font-display text-sm font-semibold text-ink">
            {translateRegion(destination.region)} · {translateType(destination.type)}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Navigation className="h-3.5 w-3.5" /> {td('Source & status')}
          </div>
          <div className="mt-1 font-display text-sm font-semibold text-ink">
            {destination.verificationStatus === 'verified-overview'
              ? td('Overview verified')
              : td('Pending local check')}
          </div>
        </div>
      </div>

      {/* Full-Width Interactive Main Destination → All Attractions Hub-and-Spoke Map */}
      <div ref={mapSectionRef} className="mt-10 scroll-mt-20">
        <DestinationHubMap
          destination={destination}
          attractions={combinedAttractions}
          attractionsLoading={attractionsLoading}
          selectedAttractionId={selectedAttractionId}
          transportMode={transportMode}
          fitAllToken={fitAllToken}
          routesByAttractionId={routesByAttractionId}
          onSelectAttraction={setSelectedAttractionId}
          onTransportModeChange={setTransportMode}
          onRoutesUpdate={setRoutesByAttractionId}
          onShowAll={() => {
            setSelectedAttractionId(null);
            setFitAllToken((n) => n + 1);
          }}
          onFitAll={() => setFitAllToken((n) => n + 1)}
        />
      </div>

      {/* Main Content Body */}
      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-8">
          <section className="rounded-xl border border-line bg-surface p-6">
            <h2 className="font-display text-xl font-semibold text-ink">{td('Overview')}</h2>
            <p className="mt-3 text-sm leading-7 text-ink-muted sm:text-base">
              {td(resolveLocalizedField(destination.translations, languageCode, 'description', destination.description))}
            </p>

            {(destination.budgetTier || destination.familyFriendly !== undefined || destination.tags.length > 0) && (
              <div className="mt-6 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-line pt-4 text-xs text-ink-subtle">
                {destination.budgetTier && (
                  <span className="font-medium text-ink-muted">
                    {td('Budget tier')}: {td(destination.budgetTier)}
                  </span>
                )}
                {destination.familyFriendly !== undefined && (
                  <>
                    {destination.budgetTier && <span aria-hidden="true">·</span>}
                    <span className="font-medium text-ink-muted">
                      {destination.familyFriendly ? td('Family friendly') : td('Best for adults / adventurers')}
                    </span>
                  </>
                )}
                {destination.tags.slice(0, 6).map((tag, idx) => (
                  <span key={tag} className="inline-flex items-center gap-2.5">
                    {(idx > 0 || destination.budgetTier || destination.familyFriendly !== undefined) && (
                      <span aria-hidden="true">·</span>
                    )}
                    <Link
                      to={`/explore?q=${encodeURIComponent(tag)}`}
                      className="capitalize hover:text-accent-text hover:underline"
                    >
                      {td(tag)}
                    </Link>
                  </span>
                ))}
              </div>
            )}
          </section>

          <DestinationAttractionsSection
            destination={destination}
            attractions={combinedAttractions}
            loading={attractionsLoading}
            selectedAttractionId={selectedAttractionId}
            transportMode={transportMode}
            routesByAttractionId={routesByAttractionId}
            onSelectAttraction={(attr) => {
              setSelectedAttractionId(attr.id);
            }}
            onViewOnMap={(attr) => {
              setSelectedAttractionId(attr.id);
              scrollToMap();
            }}
            onGetDirections={(attr) => {
              setSelectedAttractionId(attr.id);
              scrollToMap();
            }}
          />

          <section className="rounded-xl border border-line bg-surface p-6">
            <h2 className="font-display text-xl font-semibold text-ink">
              {td('Visiting guidance & official sources')}
            </h2>
            <dl className="mt-4 space-y-4 text-sm">
              <div className="border-b border-line pb-4">
                <dt className="font-medium text-ink">{td('Hours & scheduling note')}</dt>
                <dd className="mt-1 leading-relaxed text-ink-muted">
                  {td(destination.visitingInfo.openingNote)}
                </dd>
              </div>
              <div className="border-b border-line pb-4">
                <dt className="font-medium text-ink">{td('Entry fee & permit note')}</dt>
                <dd className="mt-1 leading-relaxed text-ink-muted">
                  {td(destination.visitingInfo.entryFeeNote)}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-ink">{td('Reference source')}</dt>
                <dd className="mt-1">
                  {destination.visitingInfo.officialSourceUrl ? (
                    <a
                      href={destination.visitingInfo.officialSourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline"
                    >
                      <span>{td(destination.sourceName ?? destination.visitingInfo.officialSourceLabel)}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <span className="text-ink-muted">
                      {td(destination.sourceName ?? destination.visitingInfo.officialSourceLabel)}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <WeatherForecastCard
            latitude={destination.latitude}
            longitude={destination.longitude}
            placeName={td(destination.name)}
            days={7}
          />

          {/* 360-degree view link when provided */}
          {destination.tour360Url && (
            <section className="rounded-xl border border-line bg-surface p-6">
              <h2 className="font-display text-lg font-semibold text-ink">
                {td('360-degree panoramic view')}
              </h2>
              <a
                href={destination.tour360Url}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline"
              >
                <span>{td('Open external 360° tour')}</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            </section>
          )}

          {/* AI suggestions */}
          <section className="rounded-xl border border-line bg-surface p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-semibold text-ink">
                  {td('AI travel suggestions')}
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  {td('Request custom tips and half-day pairings tailored to')} {td(destination.name)}.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadAiSuggestions}
                disabled={aiLoading}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-accent bg-surface px-4 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent-soft disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                <span>{aiLoading ? td('Generating...') : td('Get AI Tips')}</span>
              </button>
            </div>

            {aiError && (
              <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                {td(aiError)}
              </p>
            )}

            {aiSuggestions && (
              <div className="mt-4 whitespace-pre-line rounded-lg bg-surface-muted p-4 text-sm leading-relaxed text-ink">
                {aiSuggestions}
              </div>
            )}
          </section>
        </div>

        {/* Right rail: Location map + Tips + Plan trip */}
        <aside className="space-y-6 lg:col-span-4">
          <DestinationLocationMap
            destination={destination}
            nearbyDestinations={nearest}
            linkedAttractions={combinedAttractions}
            onJumpToFullMap={scrollToMap}
          />

          <div className="rounded-xl border border-line bg-surface p-6">
            <h3 className="font-display text-base font-semibold text-ink">{td('Practical tips')}</h3>
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-ink-muted">
              {destination.travelTips.map((tip) => (
                <li key={tip} className="border-b border-line pb-2.5 last:border-b-0 last:pb-0">
                  {td(tip)}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-line bg-surface p-6">
            <h3 className="font-display text-base font-semibold text-ink">
              {td('Plan this journey')}
            </h3>
            <p className="mt-2 text-sm text-ink-muted">
              {td('Add')} {td(destination.name)} {td('as a stop in the multi-destination route planner or open the AI Itinerary Builder.')}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <Link
                to={`/journey?add=${encodeURIComponent(destination.id)}`}
                className="rounded-lg bg-accent px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-accent-hover"
              >
                {td('Add to Multi-Stop Route')}
              </Link>
              <Link
                to={`/planner?destination=${encodeURIComponent(destination.name)}`}
                className="rounded-lg border border-line bg-surface px-4 py-2.5 text-center text-sm font-medium text-ink hover:bg-surface-muted"
              >
                {td('Open AI Itinerary Builder')}
              </Link>
              <Link
                to={`/map?focus=${encodeURIComponent(destination.id)}`}
                className="rounded-lg border border-line bg-surface px-4 py-2.5 text-center text-sm font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                {td('Locate on Map Explorer')}
              </Link>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface p-6">
            <h3 className="font-display text-base font-semibold text-ink">
              {td('Nearest in catalog')}
            </h3>
            <ul className="mt-3 space-y-2.5">
              {nearest.map(({ destination: near, distanceKm }) => (
                <li key={near.id} className="flex items-center justify-between gap-2 text-sm">
                  <Link
                    to={`/destinations/${near.slug}`}
                    className="font-medium text-ink hover:text-accent"
                  >
                    {td(near.name)}
                  </Link>
                  <span className="font-mono text-xs text-ink-subtle tabular-nums">
                    ~{formatDistanceKm(distanceKm)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* Nearby Destination Cards */}
      <section className="mt-14 border-t border-line pt-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold text-ink">
            {td('Nearby destinations to combine')}
          </h2>
          <Link
            to={`/explore?state=${encodeURIComponent(destination.state)}`}
            className="text-sm font-medium text-accent-text hover:underline"
          >
            {td('See more in')} {td(destination.state)}
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {nearest.map(({ destination: near }) => (
            <DestinationCard key={near.id} destination={near} />
          ))}
        </div>
      </section>

      {/* Fullscreen HD Lightbox */}
      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${td(destination.name)} ${td('fullscreen HD photograph')}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label={td('Close fullscreen view')}
            className="absolute top-4 end-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>

          {galleryItems.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActivePhotoIndex((i) => (i - 1 + galleryItems.length) % galleryItems.length);
                }}
                aria-label={td('Previous photograph')}
                className="absolute left-4 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActivePhotoIndex((i) => (i + 1) % galleryItems.length);
                }}
                aria-label={td('Next photograph')}
                className="absolute right-4 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}

          <div className="relative max-h-[90vh] w-full max-w-6xl" onClick={(e) => e.stopPropagation()}>
            <div className="overflow-hidden rounded-xl bg-black">
              <img
                src={galleryItems[activePhotoIndex]?.url ?? photoMeta?.url ?? destination.imageUrl}
                alt={td(galleryItems[activePhotoIndex]?.label ?? destination.name)}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[80vh] w-full object-contain"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200 sm:text-sm">
              <span className="font-medium text-white">
                {td(destination.name)} · {td(destination.city)}, {td(destination.state)}
                {galleryItems.length > 1 ? ` (${formatNumber(activePhotoIndex + 1)}/${formatNumber(galleryItems.length)})` : ''}
              </span>
              <span>{td(galleryItems[activePhotoIndex]?.label ?? photoMeta?.attribution ?? 'HD photograph')}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
