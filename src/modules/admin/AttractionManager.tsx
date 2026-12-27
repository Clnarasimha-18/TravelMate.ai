import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe2,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { Attraction3DCard } from '../../components/ui/Attraction3DCard';
import { DESTINATION_CATEGORIES, getCategoryLabel } from '../../config/appConfig';
import type {
  Attraction,
  ContentStatus,
  Destination,
  DestinationCategoryId,
  LocalizedPlaceText,
} from '../../types/domain';
import { useLanguage } from '../i18n/LanguageContext';
import { LocationPickerMap, type PickedLocation } from './LocationPickerMap';
import {
  buildCombinedDestinationAttractions,
  filterVisibleAttractions,
  haversineDistanceKm,
  isApproximateAttraction,
  isDerivedAttraction,
  isSafeImageAssetUrl,
  reorderAttractions,
  slugifySafeId,
  validateGlobalCoordinates,
  type GeocodedAttractionCoord,
} from '../attractions/attractionsLogic';
import {
  deleteAttractionAdmin,
  fetchGeocodedAttractionCoords,
  persistAttractionOrdersAdmin,
  saveAttractionAdmin,
} from '../attractions/attractionsService';

const QUICK_LOCALES = [
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ml', label: 'Malayalam (മലയാളം)' },
  { code: 'ur', label: 'Urdu (اردو)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'es', label: 'Spanish (Español)' },
];

interface AttractionManagerProps {
  destinations: Destination[];
  selectedDestinationId: string;
  onSelectDestinationId: (id: string) => void;
  attractions: Attraction[];
  onAttractionsChange: (next: Attraction[]) => void;
  adminUid: string;
}

interface AttractionDraft {
  id: string | null;
  name: string;
  category: DestinationCategoryId;
  shortDescription: string;
  description: string;
  country: string;
  state: string;
  district: string;
  city: string;
  locationName: string;
  latitude: number;
  longitude: number;
  placeId: string;
  imageUrl: string;
  galleryText: string;
  bestVisitingTime: string;
  entryFeeNote: string;
  visitingNote: string;
  status: ContentStatus;
  translations: Record<string, LocalizedPlaceText>;
}

function makeEmptyDraft(dest: Destination | undefined): AttractionDraft {
  return {
    id: null,
    name: '',
    category: dest?.category ?? 'attractions',
    shortDescription: '',
    description: '',
    country: dest?.country ?? 'India',
    state: dest?.state ?? '',
    district: dest?.district ?? '',
    city: '',
    locationName: '',
    // Deliberately leave coordinates blank-ish / distinct prompt so admins pick the attraction's own location!
    latitude: dest?.latitude ?? 17.385,
    longitude: dest?.longitude ?? 78.4867,
    placeId: '',
    imageUrl: '',
    galleryText: '',
    bestVisitingTime: '',
    entryFeeNote: '',
    visitingNote: '',
    status: 'published',
    translations: {},
  };
}

export function AttractionManager({
  destinations,
  selectedDestinationId,
  onSelectDestinationId,
  attractions,
  onAttractionsChange,
  adminUid,
}: AttractionManagerProps) {
  const { td } = useLanguage();
  const [destSearch, setDestSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [locationPickedExplicitly, setLocationPickedExplicitly] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [activeLocale, setActiveLocale] = useState('te');
  const [showTranslations, setShowTranslations] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);

  const getSuggestedVisitingTime = (cat: DestinationCategoryId): string => {
    switch (cat) {
      case 'temples-spiritual':
        return 'Early morning 6–9 AM or evening';
      case 'waterfalls':
        return 'Post-monsoon mornings (9 AM–4 PM)';
      case 'beaches-islands':
        return 'Sunrise or late afternoon sunset';
      case 'forts-palaces':
      case 'historical-monuments':
        return 'Morning 8–11 AM or late afternoon';
      case 'hill-stations':
      case 'mountains-valleys':
        return 'Early morning for clear views';
      default:
        return 'Morning or late afternoon';
    }
  };

  const handleAutoFillDetailsAnd3D = async (
    onlyPhoto = false,
    override?: { name?: string; city?: string; state?: string; lat?: number; lng?: number },
  ) => {
    if (!selectedDestination) return;
    const cleanName =
      override?.name?.trim() ||
      draft.name.trim() ||
      draft.locationName.split(',')[0]?.trim() ||
      '';
    if (!cleanName) {
      setFeedback({
        type: 'err',
        text: td('Search or pick the attraction location first (or enter a name), then click Auto-fill.'),
      });
      return;
    }

    setAutoFilling(true);
    setFeedback(null);
    const useLat = override?.lat ?? draft.latitude;
    const useLng = override?.lng ?? draft.longitude;
    const searchCity = override?.city?.trim() || draft.city.trim() || selectedDestination.city;
    const searchState = override?.state?.trim() || draft.state.trim() || selectedDestination.state;

    let foundImage = draft.imageUrl.trim();
    let wikiShort: string | null = null;
    let wikiFull: string | null = null;
    try {
      const resp = await fetch(
        `/api/place-info?name=${encodeURIComponent(cleanName)}&city=${encodeURIComponent(searchCity)}&state=${encodeURIComponent(searchState)}`,
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          imageUrl?: string | null;
          shortDescription?: string | null;
          description?: string | null;
        };
        if (data.imageUrl && isSafeImageAssetUrl(data.imageUrl)) {
          foundImage = data.imageUrl;
        }
        if (data.shortDescription) wikiShort = data.shortDescription;
        if (data.description) wikiFull = data.description;
      }
      // Secondary photo lookup fallback if place-info had no photo
      if (!foundImage || (onlyPhoto && foundImage === draft.imageUrl.trim())) {
        const pResp = await fetch(
          `/api/destination-photo?name=${encodeURIComponent(cleanName)}&city=${encodeURIComponent(searchCity)}&state=${encodeURIComponent(searchState)}`,
        );
        if (pResp.ok) {
          const pData = (await pResp.json()) as { imageUrl?: string | null };
          if (pData.imageUrl && isSafeImageAssetUrl(pData.imageUrl)) {
            foundImage = pData.imageUrl;
          }
        }
      }
    } catch {
      // Non-fatal: still auto-fill factual fallback descriptions and 3D aerial view
    } finally {
      setAutoFilling(false);
    }

    const distKm = haversineDistanceKm(
      selectedDestination.latitude,
      selectedDestination.longitude,
      useLat,
      useLng,
    );
    const locLabel = [searchCity, searchState].filter(Boolean).join(', ');

    if (onlyPhoto) {
      if (foundImage && foundImage !== draft.imageUrl.trim()) {
        setDraft((prev) => ({ ...prev, imageUrl: foundImage }));
        setFeedback({ type: 'ok', text: td(`Found free HD photo for "${cleanName}" and updated 3D preview!`) });
      } else {
        setFeedback({
          type: 'err',
          text: td('No free Wikimedia photo found automatically for that exact name. Try a shorter name or paste an image URL.'),
        });
      }
      return;
    }

    setDraft((prev) => ({
      ...prev,
      name: prev.name.trim() || cleanName,
      imageUrl: foundImage || prev.imageUrl,
      shortDescription:
        wikiShort ||
        prev.shortDescription.trim() ||
        `${cleanName} is a key attraction connected to ${selectedDestination.name} (~${distKm} km) in ${locLabel}.`,
      description:
        wikiFull ||
        prev.description.trim() ||
        `${cleanName} is located in ${locLabel} (${useLat.toFixed(4)}°N, ${useLng.toFixed(4)}°E), approximately ${distKm} km from the main destination ${selectedDestination.name}. Always verify current visiting hours and entry details locally before travelling.`,
      bestVisitingTime: prev.bestVisitingTime.trim() || getSuggestedVisitingTime(prev.category),
    }));
    setFeedback({
      type: 'ok',
      text: foundImage
        ? td(`Auto-filled details (Wikipedia/OSM), free HD photo & 3D preview for "${cleanName}"!`)
        : td(`Auto-filled details & 3D Aerial preview for "${cleanName}". No photo matched automatically — you can paste one or retry.`),
    });
  };

  const selectedDestination = useMemo(
    () => destinations.find((d) => d.id === selectedDestinationId) ?? destinations[0],
    [destinations, selectedDestinationId],
  );

  const [draft, setDraft] = useState<AttractionDraft>(() => makeEmptyDraft(selectedDestination));

  const filteredDestOptions = useMemo(() => {
    const q = destSearch.trim().toLowerCase();
    if (!q) return destinations.slice(0, 60);
    return destinations
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.city.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q),
      )
      .slice(0, 60);
  }, [destinations, destSearch]);

  const linkedAttractions = useMemo(() => {
    if (!selectedDestination) return [];
    return filterVisibleAttractions(attractions, selectedDestination.id, true);
  }, [attractions, selectedDestination]);

  const [geocodedCoords, setGeocodedCoords] = useState<Record<string, GeocodedAttractionCoord | null>>({});

  useEffect(() => {
    if (!selectedDestination) {
      setGeocodedCoords({});
      return;
    }
    let active = true;
    setGeocodedCoords({});
    const savedNames = new Set(linkedAttractions.map((a) => a.name.toLowerCase().trim()));
    const toGeocode = (Array.isArray(selectedDestination.attractions) ? selectedDestination.attractions : []).filter(
      (n): n is string => typeof n === 'string' && n.trim().length > 0 && !savedNames.has(n.toLowerCase().trim()),
    );
    if (toGeocode.length > 0) {
      void fetchGeocodedAttractionCoords(selectedDestination, toGeocode).then((resolved) => {
        if (!active) return;
        setGeocodedCoords(resolved);
      });
    }
    return () => {
      active = false;
    };
  }, [selectedDestination?.id, linkedAttractions.length]);

  const allKeyAttractions = useMemo(() => {
    if (!selectedDestination) return [];
    return buildCombinedDestinationAttractions(
      selectedDestination,
      linkedAttractions,
      geocodedCoords,
    );
  }, [selectedDestination, linkedAttractions, geocodedCoords]);

  const builtInCount = useMemo(
    () => allKeyAttractions.filter((a) => isDerivedAttraction(a)).length,
    [allKeyAttractions],
  );

  const openNewForm = () => {
    setEditingId(null);
    setDraft(makeEmptyDraft(selectedDestination));
    setLocationPickedExplicitly(false);
    setShowTranslations(false);
    setFeedback(null);
    setFormOpen(true);
  };

  const openEditForm = (attr: Attraction) => {
    const derived = isDerivedAttraction(attr);
    // Built-in attractions don't have a Supabase row yet: editing creates one cleanly on Save.
    setEditingId(derived ? null : attr.id);
    setDraft({
      id: derived ? null : attr.id,
      name: attr.name,
      category: attr.category,
      shortDescription: attr.shortDescription,
      description: attr.description,
      country: attr.country,
      state: attr.state,
      district: attr.district ?? '',
      city: attr.city,
      locationName: attr.locationName,
      latitude: attr.latitude,
      longitude: attr.longitude,
      placeId: derived ? '' : (attr.placeId ?? ''),
      imageUrl: attr.imageUrl ?? '',
      galleryText: (attr.galleryUrls ?? []).join('\n'),
      bestVisitingTime: attr.bestVisitingTime ?? '',
      entryFeeNote: attr.entryFeeNote ?? '',
      visitingNote: attr.visitingNote ?? '',
      status: attr.status,
      translations: attr.translations ? { ...attr.translations } : {},
    });
    setLocationPickedExplicitly(!derived && !isApproximateAttraction(attr));
    setShowTranslations(Boolean(attr.translations && Object.keys(attr.translations).length > 0));
    setFeedback(null);
    setFormOpen(true);
  };

  const handleLocationPick = (picked: PickedLocation) => {
    setLocationPickedExplicitly(true);
    setDraft((prev) => ({
      ...prev,
      name: picked.placeName && !picked.placeName.match(/^-?\d/) ? (prev.name.trim() ? prev.name : picked.placeName) : prev.name,
      locationName: picked.formattedAddress || picked.placeName,
      city: picked.city || prev.city,
      district: picked.district || prev.district,
      state: picked.state || prev.state,
      country: picked.country || prev.country,
      latitude: picked.latitude,
      longitude: picked.longitude,
      placeId: picked.placeId || prev.placeId,
    }));

    // Automatically fetch real Wikipedia summary + Wikimedia HD photo for the selected/pasted location
    const targetName =
      (draft.name.trim() || (picked.placeName && !picked.placeName.match(/^-?\d/) ? picked.placeName : '')).trim();
    if (targetName.length >= 2) {
      void handleAutoFillDetailsAnd3D(false, {
        name: targetName,
        city: picked.city,
        state: picked.state,
        lat: picked.latitude,
        lng: picked.longitude,
      });
    }
  };

  const handleSave = async (e: FormEvent, addAnotherAfter = false) => {
    e.preventDefault();
    if (!selectedDestination) return;
    setFeedback(null);

    if (draft.name.trim().length < 2) {
      setFeedback({ type: 'err', text: td('Attraction name must be at least 2 characters.') });
      return;
    }
    if (!draft.shortDescription.trim()) {
      setFeedback({ type: 'err', text: td('Add a short description for this attraction.') });
      return;
    }
    if (!validateGlobalCoordinates(draft.latitude, draft.longitude)) {
      setFeedback({ type: 'err', text: td('Select a valid geographic location on the map.') });
      return;
    }
    if (draft.imageUrl.trim() && !isSafeImageAssetUrl(draft.imageUrl.trim())) {
      setFeedback({
        type: 'err',
        text: td('Image URL must start with https:// or /. Raw base64 uploads are not stored in Supabase Postgres.'),
      });
      return;
    }

    const galleryUrls = draft.galleryText
      .split(/\n|,/)
      .map((s) => s.trim())
      .filter((u) => isSafeImageAssetUrl(u))
      .slice(0, 12);

    const isNew = editingId === null;
    const id = editingId ?? `${slugifySafeId(selectedDestination.id, 'dest')}-${slugifySafeId(draft.name, 'attr')}-${Date.now().toString().slice(-4)}`;
    const existingItem = editingId ? attractions.find((a) => a.id === editingId) : undefined;

    const record: Attraction = {
      id,
      parentDestinationId: selectedDestination.id,
      name: draft.name.trim(),
      category: draft.category,
      shortDescription: draft.shortDescription.trim(),
      description: draft.description.trim() || draft.shortDescription.trim(),
      country: draft.country.trim() || selectedDestination.country || 'India',
      state: draft.state.trim() || selectedDestination.state || 'Unknown',
      district: draft.district.trim(),
      city: draft.city.trim() || draft.locationName.trim() || selectedDestination.city,
      locationName: draft.locationName.trim() || draft.city.trim() || draft.name.trim(),
      latitude: Number(draft.latitude),
      longitude: Number(draft.longitude),
      placeId: draft.placeId.trim(),
      imageUrl: draft.imageUrl.trim() || undefined,
      galleryUrls,
      bestVisitingTime: draft.bestVisitingTime.trim(),
      entryFeeNote: draft.entryFeeNote.trim(),
      visitingNote: draft.visitingNote.trim(),
      displayOrder: existingItem ? existingItem.displayOrder : linkedAttractions.length,
      status: draft.status,
      translations: Object.fromEntries(
        Object.entries(draft.translations).filter(([, val]) =>
          Boolean(val.name?.trim() || val.shortDescription?.trim() || val.description?.trim() || val.locationName?.trim()),
        ),
      ),
    };

    setSaving(true);
    const result = await saveAttractionAdmin(record, adminUid, isNew);
    setSaving(false);

    if (!result.ok || !result.saved) {
      setFeedback({ type: 'err', text: result.error ?? td('Could not save attraction.') });
      return;
    }

    const updatedList = isNew
      ? [...attractions, result.saved]
      : attractions.map((a) => (a.id === result.saved!.id ? result.saved! : a));
    onAttractionsChange(updatedList);

    if (addAnotherAfter) {
      setEditingId(null);
      setDraft(makeEmptyDraft(selectedDestination));
      setLocationPickedExplicitly(false);
      setFeedback({ type: 'ok', text: `${td('Saved')} "${record.name}". ${td('Ready to add the next attraction.')}` });
    } else {
      setFormOpen(false);
      setFeedback({ type: 'ok', text: `${td('Saved attraction')} "${record.name}".` });
    }
  };

  const handleToggleStatus = async (attr: Attraction) => {
    const nextStatus: ContentStatus = attr.status === 'published' ? 'draft' : 'published';
    const result = await saveAttractionAdmin({ ...attr, status: nextStatus }, adminUid, false);
    if (result.ok && result.saved) {
      onAttractionsChange(attractions.map((a) => (a.id === attr.id ? result.saved! : a)));
      setFeedback({
        type: 'ok',
        text: `${attr.name}: ${nextStatus === 'published' ? td('Published') : td('Moved to draft')}.`,
      });
    } else {
      setFeedback({ type: 'err', text: result.error ?? td('Status update failed.') });
    }
  };

  const handleDelete = async (attr: Attraction) => {
    const result = await deleteAttractionAdmin(attr.id);
    if (result.ok) {
      onAttractionsChange(attractions.filter((a) => a.id !== attr.id));
      setFeedback({ type: 'ok', text: `${td('Deleted')} "${attr.name}".` });
    } else {
      setFeedback({ type: 'err', text: result.error ?? td('Delete failed.') });
    }
  };

  const handleReorder = async (attrId: string, direction: 'up' | 'down') => {
    if (!selectedDestination) return;
    const reordered = reorderAttractions(linkedAttractions, attrId, direction);
    const reorderedMap = new Map(reordered.map((r) => [r.id, r]));
    onAttractionsChange(attractions.map((a) => reorderedMap.get(a.id) ?? a));
    const res = await persistAttractionOrdersAdmin(reordered, adminUid);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? td('Failed to persist display order.') });
    }
  };

  const updateTranslationField = (field: keyof LocalizedPlaceText, value: string) => {
    setDraft((prev) => ({
      ...prev,
      translations: {
        ...prev.translations,
        [activeLocale]: {
          ...prev.translations[activeLocale],
          [field]: value,
        },
      },
    }));
  };

  const currentLocaleData = draft.translations[activeLocale] ?? {};

  return (
    <div className="space-y-6">
      {/* Main Destination Selector */}
      <div className="rounded-xl border border-line bg-surface p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {td('Filter main destinations')}
            </label>
            <input
              type="text"
              value={destSearch}
              onChange={(e) => {
                const next = e.target.value;
                setDestSearch(next);
                const q = next.trim().toLowerCase();
                if (q.length >= 2) {
                  const first = destinations.find(
                    (d) =>
                      d.name.toLowerCase().includes(q) ||
                      d.city.toLowerCase().includes(q) ||
                      d.state.toLowerCase().includes(q),
                  );
                  if (first && first.id !== selectedDestination?.id) {
                    onSelectDestinationId(first.id);
                    setFormOpen(false);
                    setFeedback(null);
                  }
                }
              }}
              placeholder={td('Type Tirupati, Taj Mahal, Hyderabad, Goa... (auto-shows key attractions)')}
              className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
            />
            {destSearch.trim().length >= 2 && filteredDestOptions.length > 0 && (
              <div className="mt-2 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                {filteredDestOptions.slice(0, 8).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      onSelectDestinationId(d.id);
                      setFormOpen(false);
                      setFeedback(null);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      d.id === selectedDestination?.id
                        ? 'border-accent bg-accent text-white'
                        : 'border-line bg-canvas text-ink-muted hover:border-gold hover:text-ink'
                    }`}
                  >
                    {d.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {td('Active main destination')}
            </label>
            <select
              value={selectedDestination?.id ?? ''}
              onChange={(e) => {
                onSelectDestinationId(e.target.value);
                setFormOpen(false);
                setFeedback(null);
              }}
              className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            >
              {filteredDestOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} — {d.city}, {d.state}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedDestination && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="text-xs text-ink-muted">
              <span className="font-semibold text-ink">{selectedDestination.name}</span> ·{' '}
              {selectedDestination.city}, {selectedDestination.state} ·{' '}
              <span className="font-mono tabular-nums">
                {selectedDestination.latitude.toFixed(4)}°, {selectedDestination.longitude.toFixed(4)}°
              </span>{' '}
              · {allKeyAttractions.length} {td('key attractions')}
              {builtInCount > 0 ? ` (${linkedAttractions.length} ${td('saved')}, ${builtInCount} ${td('built-in')})` : ''}
            </div>
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
            >
              <Plus className="h-4 w-4" />
              {td('Add Key Attraction')}
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-300/70 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-300/70 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Add / Edit Attraction Form */}
      {formOpen && selectedDestination && (
        <form
          onSubmit={(e) => void handleSave(e, false)}
          className="space-y-5 rounded-xl border border-gold/40 bg-surface p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-ink">
                {editingId ? td('Edit Key Attraction') : td('Add Key Attraction')}
              </h3>
              <p className="text-xs text-ink-muted">
                {td('Connected directly to Main Destination:')}{' '}
                <span className="font-medium text-ink">{selectedDestination.name}</span>.{' '}
                {td('Pick a location below — it auto-shows the distance, line, and 3D preview.')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={autoFilling}
                onClick={() => void handleAutoFillDetailsAnd3D(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gold/60 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-gold/20 disabled:opacity-60"
              >
                {autoFilling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-gold" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-gold" />
                )}
                <span>{autoFilling ? td('Generating…') : td('Auto-fill details & 3D')}</span>
              </button>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label={td('Close form')}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Prominent Main Destination Anchor Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-50/70 p-3.5 dark:bg-emerald-950/30">
            <div className="flex items-center gap-3">
              {selectedDestination.imageUrl ? (
                <img
                  src={selectedDestination.imageUrl}
                  alt={selectedDestination.name}
                  referrerPolicy="no-referrer"
                  className="h-12 w-16 shrink-0 rounded-lg border border-line object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-white">
                  <Star className="h-5 w-5 fill-current" />
                </div>
              )}
              <div>
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  <Star className="h-3 w-3 fill-current" />
                  <span>{td('Main Destination')}</span>
                </div>
                <div className="font-display text-sm font-semibold text-ink">
                  {selectedDestination.name}
                </div>
                <div className="text-[11px] text-ink-muted">
                  {selectedDestination.city}, {selectedDestination.state} ·{' '}
                  <span className="font-mono tabular-nums">
                    {selectedDestination.latitude.toFixed(4)}°, {selectedDestination.longitude.toFixed(4)}°
                  </span>
                </div>
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface px-3 py-1.5 text-right text-xs">
              <div className="text-[10px] uppercase tracking-wide text-ink-subtle">
                {td('Distance from main')}
              </div>
              <div className="font-mono font-semibold text-accent-text tabular-nums">
                ~{haversineDistanceKm(
                  selectedDestination.latitude,
                  selectedDestination.longitude,
                  draft.latitude,
                  draft.longitude,
                )}{' '}
                km
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Attraction name')} *
              </label>
              <input
                type="text"
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder={td('e.g., Sri Venkateswara Temple')}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Attraction category')}
              </label>
              <select
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value as DestinationCategoryId })}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              >
                {DESTINATION_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {td(cat.label)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Short description')} *
              </label>
              <input
                type="text"
                required
                maxLength={300}
                value={draft.shortDescription}
                onChange={(e) => setDraft({ ...draft, shortDescription: e.target.value })}
                placeholder={td('Concise highlight shown on attraction cards')}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Full description')}
              </label>
              <textarea
                rows={3}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder={td('Detailed overview, history, and visitor highlights')}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          {/* Individual Attraction Location Picker */}
          <div>
            {!locationPickedExplicitly && (
              <p className="mb-2 text-xs font-medium text-amber-700 dark:text-amber-300">
                {td('Tip: Search the exact locality for this attraction (e.g., Tirumala, Tiruchanur, Chandragiri) so its coordinates differ from the main city center.')}
              </p>
            )}
            <LocationPickerMap
              label="Attraction exact location & pin (shows connection to main destination)"
              value={{
                placeName: draft.locationName,
                city: draft.city,
                district: draft.district,
                state: draft.state,
                country: draft.country,
                latitude: draft.latitude,
                longitude: draft.longitude,
                placeId: draft.placeId,
              }}
              anchorPoint={{
                lat: selectedDestination.latitude,
                lng: selectedDestination.longitude,
                title: selectedDestination.name,
                subtitle: `${selectedDestination.city}, ${selectedDestination.state}`,
              }}
              catalog={destinations}
              onChange={handleLocationPick}
              heightClass="h-56"
            />

          {/* Auto-generated Free Interactive 3D Preview Card */}
          <div className="mt-4 rounded-xl border border-gold/30 bg-surface-muted/40 p-4">
            <Attraction3DCard
              name={draft.name || draft.locationName.split(',')[0] || 'New Key Attraction'}
              mainDestinationName={selectedDestination.name}
              city={draft.city || selectedDestination.city}
              state={draft.state || selectedDestination.state}
              country={draft.country || selectedDestination.country}
              categoryLabel={getCategoryLabel(draft.category)}
              latitude={draft.latitude}
              longitude={draft.longitude}
              mainLatitude={selectedDestination.latitude}
              mainLongitude={selectedDestination.longitude}
              imageUrl={draft.imageUrl && isSafeImageAssetUrl(draft.imageUrl) ? draft.imageUrl : undefined}
            />
          </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Locality / City')}
              </label>
              <input
                type="text"
                value={draft.city}
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                placeholder={td('e.g., Tirumala')}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Best visiting time')}
              </label>
              <input
                type="text"
                value={draft.bestVisitingTime}
                onChange={(e) => setDraft({ ...draft, bestVisitingTime: e.target.value })}
                placeholder={td('e.g., Early morning 5–8 AM')}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Entry fee note')}
              </label>
              <input
                type="text"
                value={draft.entryFeeNote}
                onChange={(e) => setDraft({ ...draft, entryFeeNote: e.target.value })}
                placeholder={td('e.g., Free darshan; special tickets vary')}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-ink-muted">
                  {td('Main photograph URL (https:// or /assets/...)')}
                </label>
                <button
                  type="button"
                  disabled={autoFilling}
                  onClick={() => void handleAutoFillDetailsAnd3D(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-text hover:bg-accent/20 disabled:opacity-60"
                >
                  {autoFilling ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  <span>{autoFilling ? td('Finding…') : td('Auto-find HD photo')}</span>
                </button>
              </div>
              <input
                type="text"
                value={draft.imageUrl}
                onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                placeholder="https://..."
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
              />
              {draft.imageUrl && isSafeImageAssetUrl(draft.imageUrl) && (
                <div className="mt-2 h-24 w-40 overflow-hidden rounded-lg border border-line">
                  <img src={draft.imageUrl} alt={draft.name} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                </div>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Additional gallery URLs (one per line)')}
              </label>
              <textarea
                rows={3}
                value={draft.galleryText}
                onChange={(e) => setDraft({ ...draft, galleryText: e.target.value })}
                placeholder="https://..."
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Visiting information & etiquette')}
              </label>
              <input
                type="text"
                value={draft.visitingNote}
                onChange={(e) => setDraft({ ...draft, visitingNote: e.target.value })}
                placeholder={td('Dress code, timings, parking, or permit guidance')}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Publication status')}
              </label>
              <select
                value={draft.status}
                onChange={(e) => setDraft({ ...draft, status: e.target.value as ContentStatus })}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
              >
                <option value="published">{td('Published (visible to visitors)')}</option>
                <option value="draft">{td('Draft (admin only)')}</option>
              </select>
            </div>
          </div>

          {/* Optional Multilingual Content Overrides */}
          <div className="rounded-lg border border-line bg-surface-muted/40 p-3.5">
            <button
              type="button"
              onClick={() => setShowTranslations((prev) => !prev)}
              className="flex w-full items-center justify-between text-xs font-semibold text-ink"
            >
              <span className="inline-flex items-center gap-1.5">
                <Globe2 className="h-4 w-4 text-accent-text" />
                {td('Verified multilingual translations (optional)')}
              </span>
              <span className="text-ink-subtle">{showTranslations ? td('Hide') : td('Expand')}</span>
            </button>
            {showTranslations && (
              <div className="mt-3 space-y-3 border-t border-line pt-3">
                <select
                  value={activeLocale}
                  onChange={(e) => setActiveLocale(e.target.value)}
                  className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink"
                >
                  {QUICK_LOCALES.map((loc) => (
                    <option key={loc.code} value={loc.code}>
                      {loc.label}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={currentLocaleData.name ?? ''}
                    onChange={(e) => updateTranslationField('name', e.target.value)}
                    placeholder={`${td('Localized name')} (${activeLocale})`}
                    className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={currentLocaleData.locationName ?? ''}
                    onChange={(e) => updateTranslationField('locationName', e.target.value)}
                    placeholder={`${td('Localized location')} (${activeLocale})`}
                    className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={currentLocaleData.shortDescription ?? ''}
                    onChange={(e) => updateTranslationField('shortDescription', e.target.value)}
                    placeholder={`${td('Localized short description')} (${activeLocale})`}
                    className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink sm:col-span-2"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
            >
              {td('Cancel')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={(e) => void handleSave(e, true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-accent bg-surface px-4 py-2 text-xs font-medium text-accent-text hover:bg-accent-soft disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {td('Save & Add Another Attraction')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-accent px-5 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
            >
              {saving ? td('Saving...') : editingId ? td('Save Changes') : td('Save Attraction')}
            </button>
          </div>
        </form>
      )}

      {/* Linked Attractions List (All Saved + Built-in Key Attractions) */}
      <div className="rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <h3 className="font-display text-base font-semibold text-ink">
            {td('All key attractions')} ({allKeyAttractions.length})
          </h3>
          <span className="text-xs text-ink-subtle">
            {builtInCount > 0
              ? td('Click Edit on any built-in attraction to customize its location, photo, 3D card & save it to Supabase.')
              : td('Displayed in order on the destination detail page.')}
          </span>
        </div>

        {allKeyAttractions.length === 0 ? (
          <div className="p-8 text-center">
            <MapPin className="mx-auto h-7 w-7 text-ink-subtle" />
            <p className="mt-2 text-sm font-medium text-ink">
              {td('No key attractions linked yet.')}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {td('Add attractions like temples, viewpoints, beaches, museums, or monuments with their own exact coordinates.')}
            </p>
            <button
              type="button"
              onClick={openNewForm}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white hover:bg-accent-hover"
            >
              <Plus className="h-4 w-4" />
              {td('Add First Attraction')}
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {allKeyAttractions.map((attr, idx) => {
              const isBuiltIn = isDerivedAttraction(attr);
              const isApprox = isApproximateAttraction(attr);
              const savedIdx = linkedAttractions.findIndex((s) => s.id === attr.id);
              return (
              <li key={attr.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-16 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-muted">
                    {attr.imageUrl ? (
                      <img src={attr.imageUrl} alt={attr.name} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <ImageIcon className="h-5 w-5 text-ink-subtle" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-gold">#{idx + 1}</span>
                      <span className="truncate font-display text-sm font-semibold text-ink">{attr.name}</span>
                      {isBuiltIn ? (
                        <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-700 dark:text-sky-300">
                          {isApprox ? td('Built-in · approx.') : td('Built-in · OSM')}
                        </span>
                      ) : (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            attr.status === 'published'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {td('Saved')} · {attr.status}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs text-ink-muted">
                      {getCategoryLabel(attr.category)} · {attr.locationName || attr.city}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-ink-subtle tabular-nums">
                      {Number(attr.latitude || 0).toFixed(5)}°, {Number(attr.longitude || 0).toFixed(5)}°
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {!isBuiltIn && (
                    <>
                      <button
                        type="button"
                        disabled={savedIdx <= 0}
                        onClick={() => void handleReorder(attr.id, 'up')}
                        aria-label={td('Move up')}
                        className="rounded-lg border border-line p-2 text-ink-muted hover:bg-surface-muted hover:text-ink disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={savedIdx === -1 || savedIdx >= linkedAttractions.length - 1}
                        onClick={() => void handleReorder(attr.id, 'down')}
                        aria-label={td('Move down')}
                        className="rounded-lg border border-line p-2 text-ink-muted hover:bg-surface-muted hover:text-ink disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleStatus(attr)}
                        aria-label={attr.status === 'published' ? td('Move to draft') : td('Publish')}
                        className="rounded-lg border border-line p-2 text-ink-muted hover:bg-surface-muted hover:text-ink"
                      >
                        {attr.status === 'published' ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditForm(attr)}
                    aria-label={isBuiltIn ? td('Edit & Save') : td('Edit')}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                      isBuiltIn
                        ? 'border-accent/50 bg-accent-soft text-accent-text hover:bg-accent hover:text-white'
                        : 'border-line text-ink-muted hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>{isBuiltIn ? td('Edit & Save') : td('Edit')}</span>
                  </button>
                  {!isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(attr)}
                      aria-label={td('Delete')}
                      className="rounded-lg border border-line p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
