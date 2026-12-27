import { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { AlertCircle, CheckCircle2, Globe, Link2, Loader2, LocateFixed, MapPin, Search } from 'lucide-react';
import { FreeInteractiveMap } from '../../components/ui/FreeInteractiveMap';
import type { Destination } from '../../types/domain';
import { useTheme } from '../theme/ThemeContext';
import { useLanguage } from '../i18n/LanguageContext';
import { extractAddressPartsFromComponents, validateGlobalCoordinates } from '../attractions/attractionsLogic';
import { parseCoordsFromGoogleMapsUrl } from '../suggestions/placeSuggestionsLogic';

export interface PickedLocation {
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

interface LocationPickerMapProps {
  value: {
    placeName?: string;
    city?: string;
    district?: string;
    state?: string;
    country?: string;
    latitude: number;
    longitude: number;
    placeId?: string;
  };
  catalog?: Destination[];
  onChange: (picked: PickedLocation) => void;
  label?: string;
  heightClass?: string;
  allowIndiaOnlyToggle?: boolean;
  anchorPoint?: {
    lat: number;
    lng: number;
    title: string;
    subtitle?: string;
  };
}

function PlacesAutocompleteControl({
  query,
  indiaOnly,
  onPick,
  onQueryChange,
}: {
  query: string;
  indiaOnly: boolean;
  onPick: (picked: PickedLocation) => void;
  onQueryChange: (q: string) => void;
}) {
  const { td } = useLanguage();
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastKeyRef = useRef<string | null>(null);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();
  const requestKey = `${indiaOnly ? 'in' : 'all'}:${trimmed}`;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    if (!placesLib || trimmed.length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    if (lastKeyRef.current === requestKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      lastKeyRef.current = requestKey;
      setLoading(true);
      setError(null);
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      }
      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        ...(indiaOnly ? { includedRegionCodes: ['in'] } : {}),
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions.slice(0, 6));
          setOpen(true);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Quota')) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSuggestions([]);
          setError(td('Place suggestions unavailable right now. Check API key restrictions or pick from the map.'));
          setLoading(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, trimmed, indiaOnly, requestKey, td]);

  const handleSelectSuggestion = async (s: google.maps.places.AutocompleteSuggestion) => {
    if (!s.placePrediction) return;
    try {
      const place = s.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'addressComponents'],
      });
      if (!place.location) return;
      const lat =
        typeof place.location.lat === 'function'
          ? place.location.lat()
          : (place.location.lat as unknown as number);
      const lng =
        typeof place.location.lng === 'function'
          ? place.location.lng()
          : (place.location.lng as unknown as number);
      const placeName = place.displayName || s.placePrediction.text.text;
      const parts = extractAddressPartsFromComponents(
        place.addressComponents?.map((c) => ({
          longText: c.longText,
          types: c.types,
        })),
        placeName,
      );

      const picked: PickedLocation = {
        placeName,
        formattedAddress: place.formattedAddress || s.placePrediction.text.text,
        city: parts.city || placeName,
        district: parts.district,
        state: parts.state,
        country: parts.country || (indiaOnly ? 'India' : ''),
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        placeId: place.id || s.placePrediction.placeId || '',
      };

      onPick(picked);
      onQueryChange(placeName);
      setOpen(false);
      setSuggestions([]);
      sessionTokenRef.current = null;
      lastKeyRef.current = null;

      if (map) {
        map.panTo({ lat: picked.latitude, lng: picked.longitude });
        map.setZoom(14);
      }
    } catch {
      setError(td('Could not fetch place details for that selection.'));
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
        <input
          type="text"
          value={query}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setOpen(true);
          }}
          placeholder={td('Search place (e.g., Tirupati, Hyderabad, Paris, Araku Valley)...')}
          className="w-full rounded-lg border border-line bg-canvas py-2.5 pr-3 pl-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
        />
      </div>

      {error && (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {open && (loading || suggestions.length > 0) && (
        <div className="absolute inset-x-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-surface shadow-lg">
          <div className="flex items-center gap-1.5 bg-surface-muted/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
            <Globe className="h-3 w-3" />
            {td('Google Places suggestions')}
          </div>
          {loading ? (
            <div className="px-3 py-2.5 text-xs text-ink-subtle">{td('Searching places...')}</div>
          ) : (
            suggestions.map((s) => {
              const pred = s.placePrediction;
              if (!pred) return null;
              return (
                <button
                  key={pred.placeId || pred.text.text}
                  type="button"
                  onClick={() => void handleSelectSuggestion(s)}
                  className="flex w-full items-start gap-2 border-t border-line/60 px-3 py-2 text-left text-xs text-ink hover:bg-surface-muted"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-text" />
                  <span className="min-w-0 truncate">{pred.text.text}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

function MapViewportSync({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  const prevRef = useRef<string>('');
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;

  useEffect(() => {
    if (!map || !validateGlobalCoordinates(lat, lng)) return;
    if (prevRef.current === key) return;
    prevRef.current = key;
    map.panTo({ lat, lng });
  }, [map, lat, lng, key]);

  return null;
}

export function LocationPickerMap({
  value,
  catalog = [],
  onChange,
  label = 'Search & select location',
  heightClass = 'h-64',
  allowIndiaOnlyToggle = true,
  anchorPoint,
}: LocationPickerMapProps) {
  const { resolvedTheme } = useTheme();
  const { td, languageCode } = useLanguage();
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  const [query, setQuery] = useState(value.placeName ?? '');
  const [indiaOnly, setIndiaOnly] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [osmResults, setOsmResults] = useState<PickedLocation[]>([]);
  const [searchingOsm, setSearchingOsm] = useState(false);
  const [mapsPaste, setMapsPaste] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [pickerNotice, setPickerNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const safeLat = validateGlobalCoordinates(value.latitude, value.longitude) ? value.latitude : 17.385;
  const safeLng = validateGlobalCoordinates(value.latitude, value.longitude) ? value.longitude : 78.4867;

  // Close dropdown on outside click
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setCatalogOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  // Free live OpenStreetMap place search when no Google Maps key is configured
  useEffect(() => {
    if (apiKey) return;
    const trimmed = query.trim();
    if (!catalogOpen || trimmed.length < 2) {
      setOsmResults([]);
      setSearchingOsm(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearchingOsm(true);
      fetch(`/api/place-search?q=${encodeURIComponent(trimmed)}&indiaOnly=${indiaOnly ? '1' : '0'}`)
        .then(async (r) => {
          if (!r.ok) return [];
          const data = (await r.json()) as { results?: PickedLocation[] };
          return Array.isArray(data.results) ? data.results : [];
        })
        .then((list) => {
          if (cancelled) return;
          setOsmResults(list);
        })
        .catch(() => {
          if (cancelled) return;
          setOsmResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingOsm(false);
        });
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [apiKey, query, indiaOnly, catalogOpen]);

  const reverseFillAddress = async (lat: number, lng: number, keepName = false) => {
    setLookingUp(true);
    setPickerNotice(null);
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    try {
      const r = await fetch(`/api/reverse-geocode?lat=${roundedLat}&lng=${roundedLng}`);
      if (r.ok) {
        const d = (await r.json()) as {
          city?: string;
          district?: string;
          state?: string;
          country?: string;
          locationName?: string;
        };
        const resolvedName = (keepName && value.placeName) || d.city || value.placeName || `${roundedLat.toFixed(4)}, ${roundedLng.toFixed(4)}`;
        onChange({
          placeName: resolvedName,
          formattedAddress: d.locationName || [d.city, d.state, d.country].filter(Boolean).join(', '),
          city: d.city || value.city || '',
          district: d.district || d.city || value.district || '',
          state: d.state || value.state || '',
          country: d.country || value.country || 'India',
          latitude: roundedLat,
          longitude: roundedLng,
          placeId: value.placeId || '',
        });
        setPickerNotice({
          type: 'ok',
          text: td(`Auto-filled: ${[d.city, d.state, d.country].filter(Boolean).join(', ') || `${roundedLat.toFixed(4)}, ${roundedLng.toFixed(4)}`}`),
        });
        return;
      }
    } catch {
      // Fallback to raw coords below
    } finally {
      setLookingUp(false);
    }
    emitCoordsUpdate(roundedLat, roundedLng);
  };

  const handlePasteFill = async () => {
    const raw = mapsPaste.trim();
    if (!raw) {
      setPickerNotice({ type: 'err', text: td('Paste a Google Maps link or coordinates like 17.3616, 78.4747.') });
      return;
    }
    // Support plain "lat, lng" input as well as full Google Maps URLs
    const plainMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
    const parsed = plainMatch
      ? { latitude: Number(plainMatch[1]), longitude: Number(plainMatch[2]) }
      : parseCoordsFromGoogleMapsUrl(raw);
    if (!parsed || !validateGlobalCoordinates(parsed.latitude, parsed.longitude)) {
      setPickerNotice({
        type: 'err',
        text: td('Could not find coordinates in that link. Try a full Google Maps URL or "17.3616, 78.4747".'),
      });
      return;
    }
    setMapsPaste('');
    await reverseFillAddress(parsed.latitude, parsed.longitude, true);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setPickerNotice({ type: 'err', text: td('GPS location is not supported in this browser.') });
      return;
    }
    setLookingUp(true);
    setPickerNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void reverseFillAddress(pos.coords.latitude, pos.coords.longitude, false);
      },
      () => {
        setLookingUp(false);
        setPickerNotice({ type: 'err', text: td('Location permission was denied. Search or click the map instead.') });
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const catalogMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || q.length < 2) return catalog.slice(0, 6);
    return catalog
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.city.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q) ||
          (d.district?.toLowerCase().includes(q) ?? false),
      )
      .slice(0, 6);
  }, [catalog, query]);

  const emitCoordsUpdate = (lat: number, lng: number) => {
    onChange({
      placeName: value.placeName || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      formattedAddress: value.placeName || '',
      city: value.city || '',
      district: value.district || '',
      state: value.state || '',
      country: value.country || 'India',
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      placeId: value.placeId || '',
    });
  };

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface-muted/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
          {td(label)}
        </label>
        {allowIndiaOnlyToggle && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted">
            <input
              type="checkbox"
              checked={indiaOnly}
              onChange={(e) => setIndiaOnly(e.target.checked)}
              className="rounded border-line accent-accent"
            />
            {td('Limit to India')}
          </label>
        )}
      </div>

      {apiKey ? (
        <APIProvider apiKey={apiKey} language={languageCode}>
          <PlacesAutocompleteControl
            query={query}
            indiaOnly={indiaOnly}
            onQueryChange={setQuery}
            onPick={onChange}
          />

          <div className={`relative w-full overflow-hidden rounded-lg border border-line ${heightClass}`}>
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={{ lat: safeLat, lng: safeLng }}
              defaultZoom={12}
              colorScheme={resolvedTheme === 'dark' ? 'DARK' : 'LIGHT'}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={true}
              fullscreenControl={true}
              style={{ width: '100%', height: '100%' }}
              onClick={(ev) => {
                const ll = ev.detail.latLng;
                if (ll) emitCoordsUpdate(ll.lat, ll.lng);
              }}
            >
              <MapViewportSync lat={safeLat} lng={safeLng} />
              <AdvancedMarker
                position={{ lat: safeLat, lng: safeLng }}
                draggable={true}
                title={value.placeName || td('Selected location')}
                onDragEnd={(ev) => {
                  const pos = ev.latLng;
                  if (pos) {
                    emitCoordsUpdate(pos.lat(), pos.lng());
                  }
                }}
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-accent text-white shadow-lg">
                  <MapPin className="h-4 w-4" />
                </div>
              </AdvancedMarker>
            </GoogleMap>
          </div>
          <p className="text-[11px] text-ink-subtle">
            {td('Search above to auto-fill address fields, or click the map / drag the pin to fine-tune exact coordinates.')}
          </p>
        </APIProvider>
      ) : (
        <div className="space-y-3">
          {/* 1. Free global place search (OpenStreetMap Photon + Catalog) */}
          <div ref={searchWrapRef} className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
            <input
              type="text"
              value={query}
              onFocus={() => setCatalogOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setCatalogOpen(true);
              }}
              placeholder={td('Search ANY place (e.g., Lepakshi, Mehtab Bagh, Ooty Lake)...')}
              className="w-full rounded-lg border border-line bg-canvas py-2.5 pr-9 pl-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
            />
            {searchingOsm && (
              <Loader2 className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin text-accent" />
            )}
            {catalogOpen && (osmResults.length > 0 || catalogMatches.length > 0 || searchingOsm) && (
              <div className="absolute inset-x-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-surface shadow-lg">
                {osmResults.length > 0 && (
                  <>
                    <div className="border-b border-line/60 bg-surface-muted/60 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                      {td('OpenStreetMap live results (auto-fills address)')}
                    </div>
                    {osmResults.map((item, idx) => (
                      <button
                        key={`osm-${item.placeId || idx}-${item.latitude}`}
                        type="button"
                        onClick={() => {
                          onChange(item);
                          setQuery(item.placeName);
                          setCatalogOpen(false);
                          setPickerNotice({
                            type: 'ok',
                            text: td(`Selected ${item.placeName} (${item.city || item.state || item.country})`),
                          });
                        }}
                        className="flex w-full items-center justify-between gap-2 border-b border-line/60 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-surface-muted"
                      >
                        <span className="truncate font-medium text-ink">{item.placeName}</span>
                        <span className="shrink-0 text-[11px] text-ink-subtle">
                          {[item.city !== item.placeName ? item.city : '', item.state, item.country]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      </button>
                    ))}
                  </>
                )}
                {catalogMatches.length > 0 && (
                  <>
                    <div className="border-b border-line/60 bg-surface-muted/60 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                      {td('Existing catalog places')}
                    </div>
                    {catalogMatches.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          onChange({
                            placeName: d.name,
                            formattedAddress: `${d.city}, ${d.state}, ${d.country}`,
                            city: d.city,
                            district: d.district ?? '',
                            state: d.state,
                            country: d.country,
                            latitude: d.latitude,
                            longitude: d.longitude,
                            placeId: d.placeId ?? '',
                          });
                          setQuery(d.name);
                          setCatalogOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 border-b border-line/60 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-surface-muted"
                      >
                        <span className="truncate font-medium text-ink">{d.name}</span>
                        <span className="shrink-0 text-[11px] text-ink-subtle">
                          {d.city}, {d.state}
                        </span>
                      </button>
                    ))}
                  </>
                )}
                {searchingOsm && osmResults.length === 0 && (
                  <p className="px-3 py-2 text-xs text-ink-subtle">{td('Searching OpenStreetMap…')}</p>
                )}
              </div>
            )}
          </div>

          {/* 2. Quick Paste (Google Maps link / lat, lng) + 1-tap GPS */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
              <input
                type="text"
                value={mapsPaste}
                onChange={(e) => setMapsPaste(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handlePasteFill();
                  }
                }}
                placeholder={td('Or paste a Google Maps link / "17.3616, 78.4747"')}
                className="w-full rounded-lg border border-line bg-canvas py-2 pr-3 pl-8 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                disabled={lookingUp}
                onClick={() => void handlePasteFill()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
              >
                {lookingUp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
                <span>{td('Fill')}</span>
              </button>
              <button
                type="button"
                disabled={lookingUp}
                onClick={handleUseMyLocation}
                title={td('Use my current GPS location')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink hover:border-accent hover:text-accent-text disabled:opacity-60"
              >
                <LocateFixed className="h-3.5 w-3.5" />
                <span>{td('My GPS')}</span>
              </button>
            </div>
          </div>

          {pickerNotice && (
            <p
              className={`flex items-center gap-1.5 text-xs ${
                pickerNotice.type === 'ok'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {pickerNotice.type === 'ok' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{pickerNotice.text}</span>
            </p>
          )}

          {/* 3. Interactive OpenStreetMap (click auto-fills city, district, state, country) */}
          <FreeInteractiveMap
            center={{ lat: safeLat, lng: safeLng }}
            zoom={12}
            markers={[
              ...(anchorPoint && validateGlobalCoordinates(anchorPoint.lat, anchorPoint.lng)
                ? [
                    {
                      id: 'anchor-main-dest',
                      lat: anchorPoint.lat,
                      lng: anchorPoint.lng,
                      title: `${anchorPoint.title} (${td('Main destination')})`,
                      subtitle: anchorPoint.subtitle,
                      kind: 'primary' as const,
                      color: '#047857',
                      label: '★',
                    },
                  ]
                : []),
              {
                id: 'picked-pin',
                lat: safeLat,
                lng: safeLng,
                title: value.placeName || td('Selected location'),
                subtitle: `${safeLat.toFixed(4)}°, ${safeLng.toFixed(4)}°`,
                kind: anchorPoint ? ('attraction' as const) : ('primary' as const),
                color: anchorPoint ? '#b45309' : '#047857',
                label: anchorPoint ? '1' : '★',
              },
            ]}
            polylines={
              anchorPoint && validateGlobalCoordinates(anchorPoint.lat, anchorPoint.lng)
                ? [
                    {
                      id: 'anchor-to-picked',
                      points: [
                        { lat: anchorPoint.lat, lng: anchorPoint.lng },
                        { lat: safeLat, lng: safeLng },
                      ],
                      color: '#b45309',
                      weight: 3,
                      opacity: 0.9,
                      dashed: true,
                    },
                  ]
                : []
            }
            onMapClick={(lat, lng) => void reverseFillAddress(lat, lng, true)}
            fitBoundsKey={`${safeLat},${safeLng}:${anchorPoint ? `${anchorPoint.lat},${anchorPoint.lng}` : ''}`}
            className="h-[260px] w-full"
            ariaLabel={td('Click map to pick coordinates')}
          />
          <p className="text-[11px] text-ink-subtle">
            {td('Search above, paste a Google Maps link, tap My GPS, or click the map — City, District, State & Country auto-fill for free.')}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-ink-muted">{td('Latitude')}</label>
              <input
                type="number"
                step="0.0001"
                min={-90}
                max={90}
                value={safeLat}
                onChange={(e) => emitCoordsUpdate(Number(e.target.value), safeLng)}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-ink-muted">{td('Longitude')}</label>
              <input
                type="number"
                step="0.0001"
                min={-180}
                max={180}
                value={safeLng}
                onChange={(e) => emitCoordsUpdate(safeLat, Number(e.target.value))}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink"
              />
            </div>
          </div>
        </div>
      )}

      {/* Compact Verified Coordinates Readout */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line/70 pt-2.5 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1 font-medium text-accent-text">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span className="font-mono tabular-nums">
            {safeLat.toFixed(5)}°, {safeLng.toFixed(5)}°
          </span>
        </span>
        {value.city && <span>{value.city}</span>}
        {value.state && <span>· {value.state}</span>}
        {value.country && <span>· {value.country}</span>}
        {value.placeId && (
          <span className="truncate font-mono text-[10px] text-ink-subtle" title={value.placeId}>
            ID: {value.placeId.slice(0, 18)}…
          </span>
        )}
      </div>
    </div>
  );
}
