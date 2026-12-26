import { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, Compass, Navigation, Route as RouteIcon } from 'lucide-react';
import { FreeInteractiveMap, type FreeMapMarker, type FreeMapPolyline } from '../../components/ui/FreeInteractiveMap';
import type { JourneyStop, JourneyTravelMode, RouteLegInfo } from '../../types/domain';
import { useTheme } from '../theme/ThemeContext';
import {
  computeStraightLineLegs,
  formatDistanceKm,
  formatDurationMillis,
  toGoogleTravelMode,
  TRAVEL_MODE_LABELS,
} from './journeyLogic';
import { useLanguage } from '../i18n/LanguageContext';

export interface RouteComputationUpdate {
  legs: RouteLegInfo[];
  totalDistanceKm: number;
  totalDurationMinutes: number;
  routeSource: 'google-routes' | 'straight-line-estimate';
  errorMessage?: string;
}

interface JourneyRouteMapProps {
  start: JourneyStop;
  end: JourneyStop;
  intermediates: JourneyStop[];
  travelMode: JourneyTravelMode;
  onRouteComputed?: (update: RouteComputationUpdate) => void;
  heightClass?: string;
}

interface AlternativeSummary {
  index: number;
  label: string;
  distanceMeters: number;
  durationMillis: number;
}

function isQuotaError(err: unknown): boolean {
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return (
    text.includes('429') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('Quota')
  );
}

function serializeStop(stop: JourneyStop): string {
  return `${stop.lat.toFixed(5)},${stop.lng.toFixed(5)}`;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

interface RouteLayerProps {
  start: JourneyStop;
  end: JourneyStop;
  intermediates: JourneyStop[];
  travelMode: JourneyTravelMode;
  selectedAltIndex: number;
  onAlternatives: (alts: AlternativeSummary[]) => void;
  onStatus: (status: { loading: boolean; error: string | null; source: 'google-routes' | 'straight-line-estimate' }) => void;
  onRouteComputed?: (update: RouteComputationUpdate) => void;
}

function RoutePolylineLayer({
  start,
  end,
  intermediates,
  travelMode,
  selectedAltIndex,
  onAlternatives,
  onStatus,
  onRouteComputed,
}: RouteLayerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const routesCacheRef = useRef<google.maps.routes.Route[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);

  const onRouteComputedRef = useRef(onRouteComputed);
  const onAlternativesRef = useRef(onAlternatives);
  const onStatusRef = useRef(onStatus);
  const startRef = useRef(start);
  const endRef = useRef(end);
  const intermediatesRef = useRef(intermediates);

  useEffect(() => {
    onRouteComputedRef.current = onRouteComputed;
    onAlternativesRef.current = onAlternatives;
    onStatusRef.current = onStatus;
    startRef.current = start;
    endRef.current = end;
    intermediatesRef.current = intermediates;
  });

  const googleMode = toGoogleTravelMode(travelMode);
  const isTransitWithStops = travelMode === 'BUS' || travelMode === 'TRAIN';
  const effectiveIntermediates = isTransitWithStops ? [] : intermediates;

  const originKey = serializeStop(start);
  const destinationKey = serializeStop(end);
  const intermediatesKey = effectiveIntermediates.map(serializeStop).join('|');
  const requestKey = `${originKey}->${intermediatesKey}->${destinationKey}:${googleMode}`;

  const renderSelectedRoute = (routeList: google.maps.routes.Route[], altIdx: number) => {
    if (!map || routeList.length === 0) return;
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    const safeIdx = altIdx >= 0 && altIdx < routeList.length ? altIdx : 0;
    const chosen = routeList[safeIdx];
    const allStopsSeq = [startRef.current, ...(isTransitWithStops ? [] : intermediatesRef.current), endRef.current];

    // Draw inactive alternatives first in subtle slate
    routeList.forEach((rt, idx) => {
      if (idx === safeIdx) return;
      const altPolys = rt.createPolylines();
      altPolys.forEach((poly) => {
        poly.setOptions({
          strokeColor: '#64748b',
          strokeOpacity: 0.45,
          strokeWeight: 4,
          zIndex: 1,
        });
        poly.setMap(map);
      });
      polylinesRef.current.push(...altPolys);
    });

    // Draw active route in Deep Forest Green
    const activePolys = chosen.createPolylines();
    activePolys.forEach((poly) => {
      poly.setOptions({
        strokeColor: '#1b4332',
        strokeOpacity: 0.95,
        strokeWeight: 6,
        zIndex: 5,
      });
      poly.setMap(map);
    });
    polylinesRef.current.push(...activePolys);

    if (chosen.viewport) {
      map.fitBounds(chosen.viewport, 48);
    }

    const rawLegs = chosen.legs ?? [];
    const legs: RouteLegInfo[] = rawLegs.map((leg, i) => ({
      fromLabel: allStopsSeq[i]?.name ?? `Stop ${i + 1}`,
      toLabel: allStopsSeq[i + 1]?.name ?? `Stop ${i + 2}`,
      distanceMeters: leg.distanceMeters ?? 0,
      durationMillis: leg.durationMillis ?? 0,
      source: 'google-routes',
    }));

    const totalDistanceMeters = chosen.distanceMeters ?? legs.reduce((sum, l) => sum + l.distanceMeters, 0);
    const totalDurationMs = chosen.durationMillis ?? legs.reduce((sum, l) => sum + l.durationMillis, 0);

    onRouteComputedRef.current?.({
      legs,
      totalDistanceKm: Math.round((totalDistanceMeters / 1000) * 10) / 10,
      totalDurationMinutes: Math.round(totalDurationMs / 60000),
      routeSource: 'google-routes',
    });
  };

  useEffect(() => {
    if (!routesLib || !map) return;

    if (lastFetchedKeyRef.current === requestKey && routesCacheRef.current.length > 0) {
      renderSelectedRoute(routesCacheRef.current, selectedAltIndex);
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      routesCacheRef.current = [];

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: startRef.current.lat, lng: startRef.current.lng },
        destination: { lat: endRef.current.lat, lng: endRef.current.lng },
        ...(effectiveIntermediates.length > 0
          ? {
              intermediates: effectiveIntermediates.map((s) => ({
                location: { lat: s.lat, lng: s.lng },
              })),
            }
          : {}),
        travelMode: googleMode,
        computeAlternativeRoutes: effectiveIntermediates.length === 0 && !isTransitWithStops,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport', 'legs', 'localizedValues'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onStatusRef.current({ loading: true, error: null, source: 'google-routes' });

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;

        if (!routes || routes.length === 0) {
          const fallback = computeStraightLineLegs([
            startRef.current,
            ...intermediatesRef.current,
            endRef.current,
          ]);
          onAlternativesRef.current([]);
          onStatusRef.current({
            loading: false,
            error: `No live ${TRAVEL_MODE_LABELS[travelMode]} route was returned between these stops. Showing straight-line estimates instead.`,
            source: 'straight-line-estimate',
          });
          onRouteComputedRef.current?.({
            legs: fallback.legs,
            totalDistanceKm: fallback.totalDistanceKm,
            totalDurationMinutes: 0,
            routeSource: 'straight-line-estimate',
          });
          return;
        }

        routesCacheRef.current = routes;
        onAlternativesRef.current(
          routes.map((rt, idx) => ({
            index: idx,
            label: idx === 0 ? 'Recommended' : `Alternative ${idx}`,
            distanceMeters: rt.distanceMeters ?? 0,
            durationMillis: rt.durationMillis ?? 0,
          })),
        );
        onStatusRef.current({ loading: false, error: null, source: 'google-routes' });
        renderSelectedRoute(routes, 0);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;

        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }

        const fallback = computeStraightLineLegs([
          startRef.current,
          ...intermediatesRef.current,
          endRef.current,
        ]);
        const msg = err instanceof Error ? err.message : 'Unable to compute live route.';
        onAlternativesRef.current([]);
        onStatusRef.current({
          loading: false,
          error: `Live routing unavailable (${msg}). Showing straight-line distances only — travel times are not estimated without live routing.`,
          source: 'straight-line-estimate',
        });
        onRouteComputedRef.current?.({
          legs: fallback.legs,
          totalDistanceKm: fallback.totalDistanceKm,
          totalDurationMinutes: 0,
          routeSource: 'straight-line-estimate',
          errorMessage: msg,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, requestKey, googleMode, travelMode, isTransitWithStops]);

  useEffect(() => {
    if (routesCacheRef.current.length > 0) {
      renderSelectedRoute(routesCacheRef.current, selectedAltIndex);
    }
  }, [selectedAltIndex]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function JourneyRouteMap({
  start,
  end,
  intermediates,
  travelMode,
  onRouteComputed,
  heightClass = 'h-[460px] lg:h-[540px]',
}: JourneyRouteMapProps) {
  const { resolvedTheme } = useTheme();
  const { td, languageCode } = useLanguage();
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  const [selectedMarker, setSelectedMarker] = useState<{ stop: JourneyStop; label: string; role: string } | null>(null);
  const [alternatives, setAlternatives] = useState<AlternativeSummary[]>([]);
  const [selectedAltIndex, setSelectedAltIndex] = useState(0);
  const [status, setStatus] = useState<{
    loading: boolean;
    error: string | null;
    source: 'google-routes' | 'straight-line-estimate';
  }>({ loading: false, error: null, source: apiKey ? 'google-routes' : 'straight-line-estimate' });

  const allStops = [start, ...intermediates, end];

  useEffect(() => {
    setSelectedAltIndex(0);
  }, [start.lat, start.lng, end.lat, end.lng, intermediates.length, travelMode]);

  useEffect(() => {
    if (!apiKey) {
      const fallback = computeStraightLineLegs(allStops);
      onRouteComputed?.({
        legs: fallback.legs,
        totalDistanceKm: fallback.totalDistanceKm,
        totalDurationMinutes: 0,
        routeSource: 'straight-line-estimate',
      });
    }
  }, [apiKey, start.lat, start.lng, end.lat, end.lng, intermediates.map((s) => s.id).join('|')]);

  const centerLat = allStops.reduce((s, p) => s + p.lat, 0) / Math.max(allStops.length, 1);
  const centerLng = allStops.reduce((s, p) => s + p.lng, 0) / Math.max(allStops.length, 1);

  if (!apiKey) {
    const osmMarkers: FreeMapMarker[] = allStops.map((stop, idx) => {
      const isStart = idx === 0;
      const isEnd = idx === allStops.length - 1;
      return {
        id: stop.id || `stop-${idx}`,
        lat: stop.lat,
        lng: stop.lng,
        title: stop.name,
        subtitle: isStart
          ? td('Starting point')
          : isEnd
            ? td('Final destination')
            : `${td('Stop')} ${idx}`,
        label: isStart ? 'S' : isEnd ? 'E' : String(idx),
        color: isStart ? '#047857' : isEnd ? '#b45309' : '#2563eb',
        kind: isStart || isEnd ? 'primary' : 'stop',
      };
    });

    const osmPolylines: FreeMapPolyline[] =
      allStops.length >= 2
        ? [
            {
              id: 'journey-route',
              points: allStops.map((s) => ({ lat: s.lat, lng: s.lng })),
              color: '#2f7354',
              weight: 3.5,
              opacity: 0.85,
              dashed: true,
            },
          ]
        : [];

    return (
      <FreeInteractiveMap
        center={{ lat: centerLat, lng: centerLng }}
        zoom={6}
        markers={osmMarkers}
        polylines={osmPolylines}
        fitBoundsKey={allStops.map((s) => `${s.lat},${s.lng}`).join('|')}
        className={`w-full ${heightClass}`}
        ariaLabel={td('Interactive OpenStreetMap journey route')}
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Status & Walking / Transit Honest Notices */}
      {travelMode === 'WALKING' && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{td('Walking routes are in beta and may lack clear sidewalks or pedestrian paths. Exercise caution and confirm safe paths locally.')}</span>
        </div>
      )}

      {(travelMode === 'BUS' || travelMode === 'TRAIN') && intermediates.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-sky-300/70 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-200">
          <Navigation className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{td('Transit routing computes start-to-destination directly because intermediate waypoints are not supported by transit routes. Switch to Car or Bike to route through every stop.')}</span>
        </div>
      )}

      {status.error && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{td(status.error)}</span>
        </div>
      )}

      {/* Selectable Route Alternatives */}
      {alternatives.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-xs font-medium text-ink-muted">
            <RouteIcon className="h-3.5 w-3.5" />
            {td('Route options')}:
          </span>
          {alternatives.map((alt) => {
            const active = selectedAltIndex === alt.index;
            return (
              <button
                key={alt.index}
                type="button"
                onClick={() => setSelectedAltIndex(alt.index)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors tabular-nums ${
                  active
                    ? 'border-accent bg-accent text-white'
                    : 'border-line bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                {td(alt.label)} · {formatDistanceKm(alt.distanceMeters)}
                {alt.durationMillis > 0 ? ` · ${formatDurationMillis(alt.durationMillis)}` : ''}
              </button>
            );
          })}
        </div>
      )}

      {/* Interactive Google Map */}
      <div className={`relative w-full overflow-hidden rounded-xl border border-line bg-surface ${heightClass}`}>
        <APIProvider apiKey={apiKey} language={languageCode} region="IN">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={{ lat: centerLat, lng: centerLng }}
            defaultZoom={6}
            colorScheme={resolvedTheme === 'dark' ? 'DARK' : 'LIGHT'}
            gestureHandling="greedy"
            mapTypeControl={true}
            streetViewControl={false}
            fullscreenControl={true}
            style={{ width: '100%', height: '100%' }}
          >
            <RoutePolylineLayer
              start={start}
              end={end}
              intermediates={intermediates}
              travelMode={travelMode}
              selectedAltIndex={selectedAltIndex}
              onAlternatives={setAlternatives}
              onStatus={setStatus}
              onRouteComputed={onRouteComputed}
            />

            {allStops.map((stop, idx) => {
              const isStart = idx === 0;
              const isEnd = idx === allStops.length - 1;
              const badge = isStart ? 'S' : isEnd ? 'E' : String(idx);
              const role = isStart ? 'Starting Point' : isEnd ? 'Final Destination' : stop.isMandatory ? 'Mandatory Stop' : `Stop ${idx}`;
              const bgClass = isStart
                ? 'bg-emerald-600 text-white border-white'
                : isEnd
                  ? 'bg-rose-600 text-white border-white'
                  : stop.isMandatory
                    ? 'bg-amber-600 text-white border-white'
                    : 'bg-[#1b4332] text-white border-white';

              return (
                <AdvancedMarker
                  key={`${stop.id}-${idx}`}
                  position={{ lat: stop.lat, lng: stop.lng }}
                  title={`${badge}. ${td(stop.name)}`}
                  onClick={() => setSelectedMarker({ stop, label: badge, role })}
                >
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold shadow-md transition-transform hover:scale-110 ${bgClass}`}
                  >
                    {badge}
                  </div>
                </AdvancedMarker>
              );
            })}

            {selectedMarker && (
              <InfoWindow
                position={{ lat: selectedMarker.stop.lat, lng: selectedMarker.stop.lng }}
                onCloseClick={() => setSelectedMarker(null)}
              >
                <div className="max-w-[220px] p-1 text-slate-900">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#1b4332]">
                    {td(selectedMarker.role)}
                  </div>
                  <div className="mt-0.5 text-sm font-bold">{td(selectedMarker.stop.name)}</div>
                  <div className="text-xs text-slate-600">
                    {td(selectedMarker.stop.city)}, {td(selectedMarker.stop.state)}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-500">
                    {selectedMarker.stop.lat.toFixed(4)}°N, {selectedMarker.stop.lng.toFixed(4)}°E
                  </div>
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </APIProvider>

        {status.loading && (
          <div className="pointer-events-none absolute top-3 left-3 rounded-lg border border-line bg-surface/95 px-3 py-1.5 text-xs font-medium text-ink shadow-sm">
            {td('Calculating live route…')}
          </div>
        )}
      </div>

      {/* Compact Marker Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-emerald-600" />{td('Start (S)')}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-[#1b4332]" />{td('Stop')}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-amber-600" />{td('Mandatory Stop')}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full bg-rose-600" />{td('Destination (E)')}</span>
      </div>
    </div>
  );
}
