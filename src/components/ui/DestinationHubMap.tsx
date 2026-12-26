import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Link } from 'react-router-dom';
import { FreeInteractiveMap, type FreeMapMarker, type FreeMapPolyline } from './FreeInteractiveMap';
import {
  AlertTriangle,
  Bus,
  Car,
  Compass,
  ExternalLink,
  Footprints,
  Info,
  Loader2,
  MapPin,
  Maximize2,
  Navigation,
  Route,
  Star,
  X,
} from 'lucide-react';
import type { Attraction, Destination } from '../../types/domain';
import { useTheme } from '../../modules/theme/ThemeContext';
import { useLanguage } from '../../modules/i18n/LanguageContext';
import {
  buildHubSpokeConnections,
  computeBoundsForLocations,
  formatRouteDuration,
  getGoogleMapsDirectionsUrl,
  getRouteSpokeColor,
  getTransportModeLabel,
  isApproximateAttraction,
  isQuotaOrAuthError,
  projectPointsToViewport,
  resolveLocalizedField,
  type AttractionRouteData,
  type AttractionTransportMode,
  type HubSpokeConnection,
} from '../../modules/attractions/attractionsLogic';

interface DestinationHubMapProps {
  destination: Destination;
  attractions: Attraction[];
  attractionsLoading: boolean;
  selectedAttractionId: string | null;
  transportMode: AttractionTransportMode;
  fitAllToken: number;
  routesByAttractionId: Record<string, AttractionRouteData>;
  onSelectAttraction: (attractionId: string | null) => void;
  onTransportModeChange: (mode: AttractionTransportMode) => void;
  onRoutesUpdate: (next: Record<string, AttractionRouteData>) => void;
  onShowAll: () => void;
  onFitAll: () => void;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

interface HubSpokeRoutesLayerProps {
  destinationId: string;
  originLat: number;
  originLng: number;
  connections: HubSpokeConnection[];
  selectedAttractionId: string | null;
  transportMode: AttractionTransportMode;
  fitAllToken: number;
  onSelectAttraction: (attractionId: string | null) => void;
  onRoutesUpdate: (next: Record<string, AttractionRouteData>) => void;
  onLoadingProgress: (done: number, total: number) => void;
  onQuotaHit: (hit: boolean) => void;
}

const MAX_CONCURRENT_ROUTES = 3;

function createDashedPolylineOptions(
  color: string,
  opacity: number,
  weight: number,
  zIndex: number,
): google.maps.PolylineOptions {
  return {
    strokeColor: color,
    strokeOpacity: 0,
    strokeWeight: weight,
    zIndex,
    clickable: true,
    icons: [
      {
        icon: {
          path: 'M 0,-1 0,1',
          strokeOpacity: opacity,
          strokeColor: color,
          scale: Math.max(2.5, weight * 0.72),
        },
        offset: '0',
        repeat: '14px',
      },
    ],
  };
}

function HubSpokeRoutesLayer({
  destinationId,
  originLat,
  originLng,
  connections,
  selectedAttractionId,
  transportMode,
  fitAllToken,
  onSelectAttraction,
  onRoutesUpdate,
  onLoadingProgress,
  onQuotaHit,
}: HubSpokeRoutesLayerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesByIdRef = useRef<Record<string, google.maps.Polyline[]>>({});
  const isDashedByIdRef = useRef<Record<string, boolean>>({});
  const listenersRef = useRef<google.maps.MapsEventListener[]>([]);
  const routeViewportsRef = useRef<Record<string, google.maps.LatLngBounds | null>>({});
  const inFlightRef = useRef<Record<string, ComputeRoutesPromise | undefined>>({});
  const settledKeysRef = useRef<Set<string>>(new Set());
  const routeCacheRef = useRef<Record<string, AttractionRouteData>>({});
  const quotaExceededRef = useRef(false);
  const autoFittedKeyRef = useRef<string>('');
  const prevFitTokenRef = useRef<number>(fitAllToken);
  const lastRenderedModeRef = useRef<AttractionTransportMode>(transportMode);

  const onSelectRef = useRef(onSelectAttraction);
  const onRoutesUpdateRef = useRef(onRoutesUpdate);
  const onProgressRef = useRef(onLoadingProgress);
  const onQuotaHitRef = useRef(onQuotaHit);
  const selectedIdRef = useRef(selectedAttractionId);
  const connectionsRef = useRef(connections);

  useEffect(() => {
    onSelectRef.current = onSelectAttraction;
    onRoutesUpdateRef.current = onRoutesUpdate;
    onProgressRef.current = onLoadingProgress;
    onQuotaHitRef.current = onQuotaHit;
    selectedIdRef.current = selectedAttractionId;
    connectionsRef.current = connections;
  });

  const connectionSignature = connections
    .map(
      (c) =>
        `${c.attractionId}:${c.destination.lat.toFixed(5)},${c.destination.lng.toFixed(5)}`,
    )
    .join('|');

  const fitMapToAll = useCallback(() => {
    if (!map) return;
    const currentConnections = connectionsRef.current;
    if (currentConnections.length === 0) {
      map.panTo({ lat: originLat, lng: originLng });
      map.setZoom(13);
      return;
    }

    const bounds = computeBoundsForLocations(
      { lat: originLat, lng: originLng },
      currentConnections.map((c) => c.destination),
      0.08,
    );
    const latLngBounds = new google.maps.LatLngBounds(
      { lat: bounds.south, lng: bounds.west },
      { lat: bounds.north, lng: bounds.east },
    );

    Object.values(routeViewportsRef.current).forEach((vp) => {
      if (vp) latLngBounds.union(vp);
    });

    map.fitBounds(latLngBounds, { top: 56, right: 56, bottom: 56, left: 56 });
  }, [map, originLat, originLng]);

  const applySpokeStyles = useCallback((activeId: string | null) => {
    const hasSelection = activeId !== null;
    connectionsRef.current.forEach((conn, idx) => {
      const polys = polylinesByIdRef.current[conn.attractionId];
      if (!polys || polys.length === 0) return;
      const style = getRouteSpokeColor(idx, conn.attractionId === activeId, hasSelection);
      const isDashed = Boolean(isDashedByIdRef.current[conn.attractionId]);
      polys.forEach((poly) => {
        if (isDashed) {
          poly.setOptions(
            createDashedPolylineOptions(style.color, style.opacity, style.weight, style.zIndex),
          );
        } else {
          poly.setOptions({
            strokeColor: style.color,
            strokeOpacity: style.opacity,
            strokeWeight: style.weight,
            zIndex: style.zIndex,
            icons: null,
            clickable: true,
          });
        }
      });
    });
  }, []);

  const clearPolylines = useCallback(() => {
    listenersRef.current.forEach((l) => l.remove());
    listenersRef.current = [];
    Object.values(polylinesByIdRef.current).forEach((list) => {
      list.forEach((p) => p.setMap(null));
    });
    polylinesByIdRef.current = {};
    isDashedByIdRef.current = {};
    routeViewportsRef.current = {};
  }, []);

  const attachClickListener = useCallback((poly: google.maps.Polyline, attractionId: string) => {
    const listener = poly.addListener('click', () => {
      onSelectRef.current(attractionId);
    });
    listenersRef.current.push(listener);
  }, []);

  // Re-style existing polylines whenever selection changes (zero refetching!)
  useEffect(() => {
    applySpokeStyles(selectedAttractionId);
  }, [selectedAttractionId, applySpokeStyles]);

  // Explicit Fit All Locations / Show All trigger
  useEffect(() => {
    if (!map) return;
    if (prevFitTokenRef.current !== fitAllToken) {
      prevFitTokenRef.current = fitAllToken;
      fitMapToAll();
    }
  }, [map, fitAllToken, fitMapToAll]);

  // Initial auto-fit whenever the destination or attraction set changes
  useEffect(() => {
    if (!map) return;
    const fitKey = `${destinationId}:${originLat.toFixed(5)},${originLng.toFixed(5)}:${connectionSignature}`;
    if (autoFittedKeyRef.current !== fitKey) {
      autoFittedKeyRef.current = fitKey;
      fitMapToAll();
    }
  }, [map, destinationId, originLat, originLng, connectionSignature, fitMapToAll]);

  // Fetch independent hub-and-spoke road routes (Main -> each attraction) using Route.computeRoutes
  useEffect(() => {
    if (!map || !routesLib) return;

    const currentConnections = connectionsRef.current;
    if (currentConnections.length === 0) {
      clearPolylines();
      onRoutesUpdateRef.current({});
      onProgressRef.current(0, 0);
      return;
    }

    let cancelled = false;
    const total = currentConnections.length;
    const activeIds = new Set(currentConnections.map((c) => c.attractionId));

    if (lastRenderedModeRef.current !== transportMode) {
      clearPolylines();
      lastRenderedModeRef.current = transportMode;
    }

    // Remove polylines for attractions that were deleted or detached
    Object.keys(polylinesByIdRef.current).forEach((attrId) => {
      if (!activeIds.has(attrId)) {
        polylinesByIdRef.current[attrId]?.forEach((p) => p.setMap(null));
        delete polylinesByIdRef.current[attrId];
        delete isDashedByIdRef.current[attrId];
        delete routeViewportsRef.current[attrId];
      }
    });

    const nextSnapshot: Record<string, AttractionRouteData> = {};
    const queue: HubSpokeConnection[] = [];
    let completed = 0;

    const publishSnapshot = () => {
      if (cancelled) return;
      onRoutesUpdateRef.current({ ...nextSnapshot });
      onProgressRef.current(completed, total);
    };

    const drawStraightFallback = (conn: HubSpokeConnection, idx: number) => {
      polylinesByIdRef.current[conn.attractionId]?.forEach((p) => p.setMap(null));
      const style = getRouteSpokeColor(
        idx,
        conn.attractionId === selectedIdRef.current,
        selectedIdRef.current !== null,
      );
      const fallbackPoly = new google.maps.Polyline({
        path: [conn.origin, conn.destination],
        map,
        ...createDashedPolylineOptions(style.color, style.opacity, style.weight, style.zIndex),
      });
      attachClickListener(fallbackPoly, conn.attractionId);
      polylinesByIdRef.current[conn.attractionId] = [fallbackPoly];
      isDashedByIdRef.current[conn.attractionId] = true;
    };

    currentConnections.forEach((conn, idx) => {
      const key = `${originLat.toFixed(5)},${originLng.toFixed(5)}->${conn.destination.lat.toFixed(5)},${conn.destination.lng.toFixed(5)}:${transportMode}`;

      if (settledKeysRef.current.has(key) && routeCacheRef.current[key]) {
        const cached = routeCacheRef.current[key];
        nextSnapshot[conn.attractionId] = { ...cached, attractionId: conn.attractionId };
        completed += 1;
        // Re-ensure polyline visibility for cached straight-line fallback
        if (!polylinesByIdRef.current[conn.attractionId] || polylinesByIdRef.current[conn.attractionId].length === 0) {
          if (cached.status !== 'live-road') {
            drawStraightFallback(conn, idx);
          } else {
            queue.push(conn);
            completed -= 1;
          }
        }
        return;
      }

      if (quotaExceededRef.current) {
        const quotaData: AttractionRouteData = {
          attractionId: conn.attractionId,
          transportMode,
          status: 'quota-exceeded',
          distanceMeters: null,
          durationMillis: null,
          straightLineKm: conn.straightLineKm,
          source: 'none',
          errorMessage: 'Road route unavailable due to API quota limit.',
        };
        routeCacheRef.current[key] = quotaData;
        settledKeysRef.current.add(key);
        nextSnapshot[conn.attractionId] = quotaData;
        drawStraightFallback(conn, idx);
        completed += 1;
        return;
      }

      nextSnapshot[conn.attractionId] = {
        attractionId: conn.attractionId,
        transportMode,
        status: 'loading',
        distanceMeters: null,
        durationMillis: null,
        straightLineKm: conn.straightLineKm,
        source: 'none',
      };
      queue.push(conn);
    });

    publishSnapshot();

    if (queue.length === 0) {
      applySpokeStyles(selectedIdRef.current);
      return;
    }

    let cursor = 0;

    const processNext = async (): Promise<void> => {
      while (!cancelled && cursor < queue.length) {
        const conn = queue[cursor++];
        const idx = conn.attractionIndex;
        const key = `${originLat.toFixed(5)},${originLng.toFixed(5)}->${conn.destination.lat.toFixed(5)},${conn.destination.lng.toFixed(5)}:${transportMode}`;

        if (quotaExceededRef.current) {
          const quotaData: AttractionRouteData = {
            attractionId: conn.attractionId,
            transportMode,
            status: 'quota-exceeded',
            distanceMeters: null,
            durationMillis: null,
            straightLineKm: conn.straightLineKm,
            source: 'none',
            errorMessage: 'Road route unavailable due to API quota limit.',
          };
          routeCacheRef.current[key] = quotaData;
          settledKeysRef.current.add(key);
          nextSnapshot[conn.attractionId] = quotaData;
          drawStraightFallback(conn, idx);
          completed += 1;
          publishSnapshot();
          continue;
        }

        let promise: ComputeRoutesPromise;
        const existingInFlight = inFlightRef.current[key];
        if (existingInFlight) {
          promise = existingInFlight;
        } else {
          promise = routesLib.Route.computeRoutes({
            origin: { lat: conn.origin.lat, lng: conn.origin.lng },
            destination: { lat: conn.destination.lat, lng: conn.destination.lng },
            travelMode: transportMode as google.maps.TravelMode,
            fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
          });
          inFlightRef.current[key] = promise;
        }

        try {
          const { routes } = await promise;
          if (cancelled) return;
          delete inFlightRef.current[key];
          settledKeysRef.current.add(key);

          const chosen = routes?.[0];
          if (!chosen) {
            const unavail: AttractionRouteData = {
              attractionId: conn.attractionId,
              transportMode,
              status: 'unavailable',
              distanceMeters: null,
              durationMillis: null,
              straightLineKm: conn.straightLineKm,
              source: 'none',
              errorMessage: 'No road route returned for this travel mode.',
            };
            routeCacheRef.current[key] = unavail;
            nextSnapshot[conn.attractionId] = unavail;
            drawStraightFallback(conn, idx);
          } else {
            polylinesByIdRef.current[conn.attractionId]?.forEach((p) => p.setMap(null));
            const style = getRouteSpokeColor(
              idx,
              conn.attractionId === selectedIdRef.current,
              selectedIdRef.current !== null,
            );
            const newPolys = chosen.createPolylines();
            newPolys.forEach((poly) => {
              poly.setOptions({
                strokeColor: style.color,
                strokeOpacity: style.opacity,
                strokeWeight: style.weight,
                zIndex: style.zIndex,
                clickable: true,
              });
              poly.setMap(map);
              attachClickListener(poly, conn.attractionId);
            });
            polylinesByIdRef.current[conn.attractionId] = newPolys;
            isDashedByIdRef.current[conn.attractionId] = false;
            routeViewportsRef.current[conn.attractionId] = chosen.viewport ?? null;

            const liveData: AttractionRouteData = {
              attractionId: conn.attractionId,
              transportMode,
              status: 'live-road',
              distanceMeters: typeof chosen.distanceMeters === 'number' ? chosen.distanceMeters : null,
              durationMillis: typeof chosen.durationMillis === 'number' ? chosen.durationMillis : null,
              straightLineKm: conn.straightLineKm,
              source: 'google-routes',
            };
            routeCacheRef.current[key] = liveData;
            nextSnapshot[conn.attractionId] = liveData;
          }
        } catch (err: unknown) {
          if (cancelled) return;
          delete inFlightRef.current[key];
          settledKeysRef.current.add(key);

          const isQuota = isQuotaOrAuthError(err);
          if (isQuota) {
            quotaExceededRef.current = true;
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            onQuotaHitRef.current(true);
          }
          const failedData: AttractionRouteData = {
            attractionId: conn.attractionId,
            transportMode,
            status: isQuota ? 'quota-exceeded' : 'unavailable',
            distanceMeters: null,
            durationMillis: null,
            straightLineKm: conn.straightLineKm,
            source: 'none',
            errorMessage: isQuota
              ? 'Road route unavailable due to API quota limit.'
              : 'Road route unavailable for this attraction.',
          };
          routeCacheRef.current[key] = failedData;
          nextSnapshot[conn.attractionId] = failedData;
          drawStraightFallback(conn, idx);
        }

        completed += 1;
        publishSnapshot();
      }
    };

    const workers = Array.from(
      { length: Math.min(MAX_CONCURRENT_ROUTES, queue.length) },
      () => processNext(),
    );

    void Promise.all(workers).then(() => {
      if (cancelled) return;
      applySpokeStyles(selectedIdRef.current);
      if (selectedIdRef.current === null) {
        fitMapToAll();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    map,
    routesLib,
    originLat,
    originLng,
    transportMode,
    connectionSignature,
    applySpokeStyles,
    attachClickListener,
    clearPolylines,
    fitMapToAll,
  ]);

  useEffect(() => {
    return () => {
      clearPolylines();
    };
  }, [clearPolylines]);

  return null;
}

const SVG_WIDTH = 900;
const SVG_HEIGHT = 500;
const SVG_PADDING = 64;

function FallbackHubSpokeCanvas({
  destination,
  attractions,
  connections,
  selectedAttractionId,
  mainInfoOpen,
  fitAllToken,
  onSelectAttraction,
  onSelectMain,
}: {
  destination: Destination;
  attractions: Attraction[];
  connections: HubSpokeConnection[];
  selectedAttractionId: string | null;
  mainInfoOpen: boolean;
  fitAllToken: number;
  onSelectAttraction: (id: string | null) => void;
  onSelectMain: () => void;
}) {
  const { td, languageCode, formatDistanceKm, formatNumber } = useLanguage();
  const hasSelection = selectedAttractionId !== null;

  const markers = useMemo<FreeMapMarker[]>(() => {
    const destName = td(
      resolveLocalizedField(destination.translations, languageCode, 'name', destination.name),
    );
    const mainMarker: FreeMapMarker = {
      id: `dest-${destination.id}`,
      lat: destination.latitude,
      lng: destination.longitude,
      title: destName,
      subtitle: `${td(destination.city)}, ${td(destination.state)}`,
      kind: 'primary',
      color: '#047857',
      label: '★',
      selected: mainInfoOpen,
      onClick: onSelectMain,
    };

    const attrMarkers: FreeMapMarker[] = connections.map((conn, idx) => {
      const attr = attractions.find((a) => a.id === conn.attractionId);
      const isSelected = conn.attractionId === selectedAttractionId;
      const style = getRouteSpokeColor(idx, isSelected, hasSelection);
      const isApprox = attr ? isApproximateAttraction(attr) : false;
      const name = attr
        ? td(resolveLocalizedField(attr.translations, languageCode, 'name', attr.name))
        : conn.attractionId;
      return {
        id: conn.attractionId,
        lat: conn.destination.lat,
        lng: conn.destination.lng,
        title: name,
        subtitle: isApprox
          ? td('Approximate area near main destination')
          : `~${formatDistanceKm(conn.straightLineKm)} ${td('straight-line')}`,
        kind: 'attraction',
        color: isSelected ? '#e11d48' : style.color,
        label: formatNumber(idx + 1),
        selected: isSelected,
        onClick: () => onSelectAttraction(conn.attractionId),
      };
    });

    return [mainMarker, ...attrMarkers];
  }, [
    destination,
    attractions,
    connections,
    selectedAttractionId,
    mainInfoOpen,
    hasSelection,
    languageCode,
    td,
    formatDistanceKm,
    formatNumber,
    onSelectMain,
    onSelectAttraction,
  ]);

  const polylines = useMemo<FreeMapPolyline[]>(() => {
    return connections.map((conn, idx) => {
      const isSelected = conn.attractionId === selectedAttractionId;
      const style = getRouteSpokeColor(idx, isSelected, hasSelection);
      return {
        id: conn.id,
        points: [
          { lat: destination.latitude, lng: destination.longitude },
          conn.destination,
        ],
        color: style.color,
        weight: style.weight,
        opacity: style.opacity,
        dashed: true,
        onClick: () => onSelectAttraction(conn.attractionId),
      };
    });
  }, [connections, destination.latitude, destination.longitude, selectedAttractionId, hasSelection, onSelectAttraction]);

  const coordsSignature = useMemo(
    () =>
      connections
        .map((c) => `${c.destination.lat.toFixed(4)},${c.destination.lng.toFixed(4)}`)
        .join('|'),
    [connections],
  );

  return (
    <div className="relative" data-testid="hub-map-osm">
      <FreeInteractiveMap
        center={{ lat: destination.latitude, lng: destination.longitude }}
        zoom={13}
        markers={markers}
        polylines={polylines}
        fitBoundsKey={`${destination.id}:${fitAllToken}:${coordsSignature}`}
        className="h-[380px] w-full sm:h-[460px] lg:h-[520px]"
        ariaLabel={`${td('Interactive OpenStreetMap for')} ${td(destination.name)}`}
      />

      {connections.length === 0 && (
        <div className="pointer-events-none absolute right-4 bottom-8 left-4 z-20 mx-auto max-w-md rounded-lg border border-line bg-surface/95 px-3.5 py-2 text-center text-xs text-ink-muted shadow-sm backdrop-blur-sm">
          {td('No key attractions are linked to this destination yet. Add attractions in the Admin Dashboard to connect them here.')}
        </div>
      )}
    </div>
  );
}

export function DestinationHubMap({
  destination,
  attractions,
  attractionsLoading,
  selectedAttractionId,
  transportMode,
  fitAllToken,
  routesByAttractionId,
  onSelectAttraction,
  onTransportModeChange,
  onRoutesUpdate,
  onShowAll,
  onFitAll,
}: DestinationHubMapProps) {
  const { resolvedTheme } = useTheme();
  const { td, languageCode, formatDistanceKm, formatNumber } = useLanguage();
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  const [mainInfoOpen, setMainInfoOpen] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [quotaHit, setQuotaHit] = useState(false);

  const connections = useMemo(
    () => buildHubSpokeConnections(destination, attractions),
    [destination, attractions],
  );

  const selectedAttraction = useMemo(
    () => attractions.find((a) => a.id === selectedAttractionId) ?? null,
    [attractions, selectedAttractionId],
  );

  const selectedRoute = selectedAttraction
    ? routesByAttractionId[selectedAttraction.id] ?? null
    : null;

  const selectedConnection = selectedAttraction
    ? connections.find((c) => c.attractionId === selectedAttraction.id) ?? null
    : null;

  const localizedMainName = resolveLocalizedField(
    destination.translations,
    languageCode,
    'name',
    destination.name,
  );

  const hasLiveRoadRoutes = useMemo(
    () => Object.values(routesByAttractionId).some((r) => r.source === 'google-routes'),
    [routesByAttractionId],
  );

  const hasStraightLineFallback = useMemo(
    () =>
      !apiKey ||
      Object.values(routesByAttractionId).some(
        (r) => r.status === 'unavailable' || r.status === 'quota-exceeded',
      ),
    [apiKey, routesByAttractionId],
  );

  const handleSelectAttraction = useCallback(
    (id: string | null) => {
      if (id !== null) setMainInfoOpen(false);
      onSelectAttraction(id);
    },
    [onSelectAttraction],
  );

  const handleSelectMain = useCallback(() => {
    onSelectAttraction(null);
    setMainInfoOpen(true);
  }, [onSelectAttraction]);

  const isLoadingRoutes = progress.total > 0 && progress.done < progress.total;

  const transportOptions: Array<{
    mode: AttractionTransportMode;
    label: string;
    icon: typeof Car;
  }> = [
    { mode: 'DRIVING', label: 'Driving', icon: Car },
    { mode: 'WALKING', label: 'Walking', icon: Footprints },
    { mode: 'TRANSIT', label: 'Transit', icon: Bus },
  ];

  const directionsUrl = selectedAttraction
    ? isApproximateAttraction(selectedAttraction)
      ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
          `${destination.latitude},${destination.longitude}`,
        )}&destination=${encodeURIComponent(
          `${selectedAttraction.name}, ${destination.city}, ${destination.state}`,
        )}&travelmode=${transportMode.toLowerCase()}`
      : getGoogleMapsDirectionsUrl(
          { lat: destination.latitude, lng: destination.longitude },
          { lat: selectedAttraction.latitude, lng: selectedAttraction.longitude },
          transportMode,
        )
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${destination.latitude},${destination.longitude}`,
      )}`;

  return (
    <section
      className="rounded-2xl border border-line bg-surface p-4 sm:p-6"
      aria-label={td('Interactive destination to attractions map')}
      data-testid="destination-hub-map-section"
      data-attraction-count={connections.length}
      data-connection-mode="hub-and-spoke"
    >
      {/* Header & Controls */}
      <div className="mb-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-gold">
            <Route className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{td('Hub-and-Spoke Interactive Map')}</span>
            {connections.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {formatNumber(connections.length)} {td('independent connections')}
                </span>
              </>
            )}
          </div>
          <h2 className="mt-1 font-display text-xl font-semibold text-ink sm:text-2xl">
            {td(localizedMainName)} → {td('All Key Attractions')}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
            {td(
              'Every key attraction connects directly to the main destination. Click any marker, route line, or attraction card to inspect its location and directions.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Travel mode switcher */}
          {apiKey && (
            <div
              className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5"
              role="group"
              aria-label={td('Travel mode')}
            >
              {transportOptions.map(({ mode, label, icon: Icon }) => {
                const active = transportMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onTransportModeChange(mode)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-accent text-white shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{td(label)}</span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setMainInfoOpen(false);
              onShowAll();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent-text"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{td('Show All Attractions')}</span>
          </button>

          <button
            type="button"
            onClick={onFitAll}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{td('Fit All Locations')}</span>
          </button>
        </div>
      </div>

      {/* Live Loading / Quota Notices */}
      {isLoadingRoutes && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-line bg-surface-muted px-3 py-2 text-xs text-ink-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
          <span>
            {td('Calculating live road routes from')} {td(localizedMainName)}… (
            {formatNumber(progress.done)}/{formatNumber(progress.total)})
          </span>
        </div>
      )}

      {quotaHit && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-300/80 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {td(
              'Live road routing quota reached. Showing verified markers and dashed straight-line connections instead.',
            )}
          </span>
        </div>
      )}

      {/* Map Canvas */}
      {apiKey ? (
        <div className="relative h-[380px] w-full overflow-hidden rounded-xl border border-line sm:h-[460px] lg:h-[520px]">
          <APIProvider apiKey={apiKey} language={languageCode} libraries={['routes']}>
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={{ lat: destination.latitude, lng: destination.longitude }}
              defaultZoom={connections.length > 0 ? 11 : 13}
              colorScheme={resolvedTheme === 'dark' ? 'DARK' : 'LIGHT'}
              gestureHandling="greedy"
              streetViewControl={false}
              fullscreenControl={true}
              style={{ width: '100%', height: '100%' }}
            >
              <HubSpokeRoutesLayer
                destinationId={destination.id}
                originLat={destination.latitude}
                originLng={destination.longitude}
                connections={connections}
                selectedAttractionId={selectedAttractionId}
                transportMode={transportMode}
                fitAllToken={fitAllToken}
                onSelectAttraction={handleSelectAttraction}
                onRoutesUpdate={onRoutesUpdate}
                onLoadingProgress={(done, total) => setProgress({ done, total })}
                onQuotaHit={setQuotaHit}
              />

              {/* Main Destination Marker */}
              <AdvancedMarker
                position={{ lat: destination.latitude, lng: destination.longitude }}
                title={`${td('Main destination')}: ${td(localizedMainName)}`}
                zIndex={40}
                onClick={handleSelectMain}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full border-3 border-white bg-emerald-700 text-white shadow-xl ring-4 ring-emerald-500/25 transition-transform hover:scale-105">
                  <Star className="h-5 w-5 fill-current" aria-hidden="true" />
                </div>
              </AdvancedMarker>

              {/* Key Attraction Markers */}
              {connections.map((conn, idx) => {
                const attr = attractions.find((a) => a.id === conn.attractionId);
                if (!attr) return null;
                const attrName = resolveLocalizedField(
                  attr.translations,
                  languageCode,
                  'name',
                  attr.name,
                );
                const isActive = selectedAttractionId === attr.id;
                return (
                  <AdvancedMarker
                    key={attr.id}
                    position={conn.destination}
                    title={`${idx + 1}. ${td(attrName)}`}
                    zIndex={isActive ? 35 : 15 + idx}
                    onClick={() => handleSelectAttraction(attr.id)}
                  >
                    <div
                      className={`flex items-center justify-center rounded-full border-2 border-white font-bold text-white shadow-lg transition-transform ${
                        isActive
                          ? 'h-9 w-9 scale-110 bg-rose-600 text-sm ring-4 ring-rose-500/30'
                          : 'h-7.5 w-7.5 bg-amber-600 text-xs hover:scale-110'
                      }`}
                    >
                      {formatNumber(idx + 1)}
                    </div>
                  </AdvancedMarker>
                );
              })}

              {/* Main Destination InfoWindow */}
              {mainInfoOpen && (
                <InfoWindow
                  position={{ lat: destination.latitude, lng: destination.longitude }}
                  onCloseClick={() => setMainInfoOpen(false)}
                >
                  <div className="max-w-[230px] p-1 text-slate-900">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                      {td('Main destination')}
                    </div>
                    <div className="mt-0.5 text-sm font-bold">{td(localizedMainName)}</div>
                    <div className="mt-0.5 text-xs text-slate-600">
                      {td(destination.city)}, {td(destination.state)}
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-slate-500">
                      {destination.latitude.toFixed(4)}°, {destination.longitude.toFixed(4)}°
                    </div>
                    <div className="mt-1.5 text-[11px] font-medium text-slate-700">
                      {formatNumber(connections.length)} {td('published key attractions')}
                    </div>
                  </div>
                </InfoWindow>
              )}

              {/* Selected Attraction InfoWindow */}
              {selectedAttraction && (
                <InfoWindow
                  position={{
                    lat: selectedAttraction.latitude,
                    lng: selectedAttraction.longitude,
                  }}
                  onCloseClick={() => onSelectAttraction(null)}
                >
                  <div className="max-w-[240px] p-1 text-slate-900">
                    <div className="text-xs font-bold">
                      {td(
                        resolveLocalizedField(
                          selectedAttraction.translations,
                          languageCode,
                          'name',
                          selectedAttraction.name,
                        ),
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-600">
                      {td(localizedMainName)} → {td(selectedAttraction.locationName || selectedAttraction.city)}
                    </div>
                    <div className="mt-1.5 text-[11px] font-medium text-slate-800">
                      {selectedRoute?.source === 'google-routes' &&
                      selectedRoute.distanceMeters !== null ? (
                        <>
                          <span>
                            {td('Road distance')}:{' '}
                            {formatDistanceKm(selectedRoute.distanceMeters / 1000)}
                          </span>
                          {formatRouteDuration(selectedRoute.durationMillis) && (
                            <span>
                              {' '}
                              · {formatRouteDuration(selectedRoute.durationMillis)}
                            </span>
                          )}
                        </>
                      ) : selectedRoute?.status === 'loading' ? (
                        <span>{td('Loading road route...')}</span>
                      ) : (
                        <span>
                          {td('Road route unavailable')}
                          {selectedConnection
                            ? ` (~${formatDistanceKm(selectedConnection.straightLineKm)} ${td('straight-line')})`
                            : ''}
                        </span>
                      )}
                    </div>
                    <a
                      href={directionsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1 rounded bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-900"
                    >
                      <Navigation className="h-3 w-3" />
                      <span>{td('Get directions')}</span>
                    </a>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </APIProvider>
        </div>
      ) : (
        <FallbackHubSpokeCanvas
          destination={destination}
          attractions={attractions}
          connections={connections}
          selectedAttractionId={selectedAttractionId}
          mainInfoOpen={mainInfoOpen}
          fitAllToken={fitAllToken}
          onSelectAttraction={handleSelectAttraction}
          onSelectMain={handleSelectMain}
        />
      )}

      {/* Selected Route / Main Location Detail Panel */}
      {(selectedAttraction || mainInfoOpen) && (
        <div className="mt-4 rounded-xl border border-line bg-canvas p-4">
          {selectedAttraction ? (
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span className="font-semibold text-rose-600 dark:text-rose-400">
                    {td('Selected route')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {td(localizedMainName)} →{' '}
                    {td(
                      resolveLocalizedField(
                        selectedAttraction.translations,
                        languageCode,
                        'name',
                        selectedAttraction.name,
                      ),
                    )}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{td(getTransportModeLabel(transportMode))}</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold text-ink">
                  {td(
                    resolveLocalizedField(
                      selectedAttraction.translations,
                      languageCode,
                      'name',
                      selectedAttraction.name,
                    ),
                  )}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted tabular-nums">
                  {selectedRoute?.source === 'google-routes' &&
                  selectedRoute.distanceMeters !== null ? (
                    <>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        {td('Road distance')}:{' '}
                        {formatDistanceKm(selectedRoute.distanceMeters / 1000)}
                      </span>
                      {formatRouteDuration(selectedRoute.durationMillis) && (
                        <span>
                          {td('Est. travel time')}:{' '}
                          {formatRouteDuration(selectedRoute.durationMillis)}
                        </span>
                      )}
                    </>
                  ) : selectedRoute?.status === 'loading' ? (
                    <span>{td('Calculating road distance & travel time...')}</span>
                  ) : (
                    <>
                      <span className="font-medium text-ink-muted">
                        {isApproximateAttraction(selectedAttraction)
                          ? td('Approximate area pin near main destination')
                          : td('OpenStreetMap location pin')}
                      </span>
                      {selectedConnection && !isApproximateAttraction(selectedAttraction) && (
                        <span>
                          {td('Straight-line distance')}: ~
                          {formatDistanceKm(selectedConnection.straightLineKm)}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{td('Get Directions')}</span>
                  <ExternalLink className="h-3 w-3 opacity-80" aria-hidden="true" />
                </a>
                <Link
                  to={`/journey?add=${encodeURIComponent(destination.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink hover:border-accent hover:text-accent-text"
                >
                  <Route className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{td('Add to itinerary')}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => onSelectAttraction(null)}
                  aria-label={td('Clear selection')}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  {td('Main destination')}
                </div>
                <h3 className="mt-0.5 font-display text-lg font-semibold text-ink">
                  {td(localizedMainName)}
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {td(destination.city)}, {td(destination.state)} ·{' '}
                  <span className="font-mono tabular-nums">
                    {destination.latitude.toFixed(4)}°, {destination.longitude.toFixed(4)}°
                  </span>{' '}
                  · {formatNumber(connections.length)} {td('published key attractions')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMainInfoOpen(false)}
                aria-label={td('Close destination info')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Quick Attraction Selector Chips */}
      {!attractionsLoading && connections.length > 0 && (
        <div
          className="mt-4 flex gap-2 overflow-x-auto pb-1"
          aria-label={td('Quick select attraction connection')}
        >
          <button
            type="button"
            onClick={() => {
              setMainInfoOpen(false);
              onShowAll();
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              selectedAttractionId === null
                ? 'border-accent bg-accent-soft text-accent-text'
                : 'border-line bg-surface text-ink-muted hover:text-ink'
            }`}
          >
            <Star className="h-3 w-3" aria-hidden="true" />
            <span>{td('All')} ({formatNumber(connections.length)})</span>
          </button>

          {connections.map((conn, idx) => {
            const attr = attractions.find((a) => a.id === conn.attractionId);
            if (!attr) return null;
            const route = routesByAttractionId[attr.id];
            const isSelected = selectedAttractionId === attr.id;
            const attrName = resolveLocalizedField(attr.translations, languageCode, 'name', attr.name);
            const distText =
              route?.source === 'google-routes' && route.distanceMeters !== null
                ? formatDistanceKm(route.distanceMeters / 1000)
                : isApproximateAttraction(attr)
                  ? td('approx.')
                  : `~${formatDistanceKm(conn.straightLineKm)}`;

            return (
              <button
                key={attr.id}
                type="button"
                onClick={() => handleSelectAttraction(attr.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                  isSelected
                    ? 'border-rose-500 bg-rose-50 font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-200'
                    : 'border-line bg-surface text-ink hover:border-gold/60'
                }`}
              >
                <span
                  className={`flex h-4.5 w-4.5 items-center justify-center rounded-full text-[10px] font-bold text-white ${
                    isSelected ? 'bg-rose-600' : 'bg-amber-600'
                  }`}
                >
                  {formatNumber(idx + 1)}
                </span>
                <span className="max-w-[140px] truncate">{td(attrName)}</span>
                <span className="font-mono text-[10px] text-ink-subtle tabular-nums">
                  {distText}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Clear Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-3 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-700 text-[9px] text-white">
            ★
          </span>
          <span>{td('Main destination')}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-600 text-[9px] font-bold text-white">
            1
          </span>
          <span>{td('Key attractions')} ({formatNumber(connections.length)})</span>
        </span>
        {hasLiveRoadRoutes && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-1 w-6 rounded-full bg-teal-700" />
            <span>{td('Main → Attraction road route')}</span>
          </span>
        )}
        {hasStraightLineFallback && (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-6 border-t-2 border-dashed border-amber-600" />
            <span>{td('Main → Attraction connection')}</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-6 rounded-full bg-rose-600" />
          <span>{td('Selected route')}</span>
        </span>
      </div>
    </section>
  );
}
