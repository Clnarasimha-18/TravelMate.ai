import { useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider, useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Search, Globe } from 'lucide-react';
import type { Destination, JourneyStop } from '../../types/domain';
import { destinationToStop } from './journeyLogic';
import { useLanguage } from '../i18n/LanguageContext';

interface PlaceSearchInputProps {
  catalog: Destination[];
  placeholder?: string;
  label?: string;
  onSelect: (stop: JourneyStop) => void;
}

function LivePlacesDropdown({
  query,
  onSelect,
}: {
  query: string;
  onSelect: (stop: JourneyStop) => void;
}) {
  const { td } = useLanguage();
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastKeyRef = useRef<string | null>(null);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);

  const trimmed = query.trim();

  useEffect(() => {
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      return;
    }
    if (lastKeyRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      lastKeyRef.current = trimmed;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      }
      setLoading(true);
      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        includedRegionCodes: ['in'],
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          setSuggestions(res.suggestions.slice(0, 4));
          setLoading(false);
        })
        .catch(() => {
          if (cancelled) return;
          setSuggestions([]);
          setLoading(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, trimmed]);

  const pickSuggestion = async (s: google.maps.places.AutocompleteSuggestion) => {
    if (!s.placePrediction) return;
    try {
      const place = s.placePrediction.toPlace();
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
      if (!place.location) return;
      const lat = typeof place.location.lat === 'function' ? place.location.lat() : (place.location.lat as unknown as number);
      const lng = typeof place.location.lng === 'function' ? place.location.lng() : (place.location.lng as unknown as number);
      const name = place.displayName || s.placePrediction.text.text;
      const parts = (place.formattedAddress || '').split(',').map((p) => p.trim());
      onSelect({
        id: `custom-${s.placePrediction.placeId || Date.now()}`,
        name,
        city: parts[parts.length - 3] || parts[0] || name,
        state: parts[parts.length - 2] || 'India',
        lat,
        lng,
        isMandatory: false,
        isCustom: true,
      });
      sessionTokenRef.current = null;
      lastKeyRef.current = null;
    } catch {
      // Ignore canceled or restricted place detail lookup cleanly
    }
  };

  if (loading) {
    return (
      <div className="border-t border-line px-3 py-2 text-[11px] text-ink-subtle">
        {td('Searching Google Places…')}
      </div>
    );
  }

  if (suggestions.length === 0) return null;

  return (
    <div className="border-t border-line">
      <div className="flex items-center gap-1.5 bg-surface-muted/60 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
        <Globe className="h-3 w-3" />
        Google Places
      </div>
      {suggestions.map((s) => {
        const pred = s.placePrediction;
        if (!pred) return null;
        return (
          <button
            key={pred.placeId || pred.text.text}
            type="button"
            onClick={() => void pickSuggestion(s)}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-ink hover:bg-surface-muted"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
            <span className="truncate">{pred.text.text}</span>
          </button>
        );
      })}
    </div>
  );
}

export function PlaceSearchInput({
  catalog,
  placeholder,
  label,
  onSelect,
}: PlaceSearchInputProps) {
  const { td, languageCode } = useLanguage();
  const effectivePlaceholder = placeholder ?? td('Search Indian destinations or any city...');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.slice(0, 6);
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

  const handleSelect = (stop: JourneyStop) => {
    onSelect(stop);
    setQuery('');
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative">
      {label && <label className="mb-1 block text-xs font-medium text-ink-muted">{td(label)}</label>}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={effectivePlaceholder}
          className="w-full rounded-lg border border-line bg-surface py-2 pr-3 pl-9 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
        />
      </div>

      {open && (
        <div className="absolute inset-x-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface shadow-lg">
          {matches.length > 0 ? (
            matches.map((dest) => (
              <button
                key={dest.id}
                type="button"
                onClick={() => handleSelect(destinationToStop(dest, false))}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-surface-muted"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink">{td(dest.name)}</span>
                  <span className="block truncate text-[11px] text-ink-subtle">
                    {td(dest.city)}, {td(dest.state)}
                  </span>
                </span>
                <span className="shrink-0 rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent">
                  {td('Catalog')}
                </span>
              </button>
            ))
          ) : (
            <div className="px-3 py-2 text-xs text-ink-subtle">{td('No matching catalog places.')}</div>
          )}

          {apiKey && query.trim().length >= 3 && (
            <APIProvider apiKey={apiKey} language={languageCode} region="IN">
              <LivePlacesDropdown query={query} onSelect={handleSelect} />
            </APIProvider>
          )}
        </div>
      )}
    </div>
  );
}
