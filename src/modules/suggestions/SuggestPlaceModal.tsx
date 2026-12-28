import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Image as ImageIcon,
  Link2,
  Loader2,
  LocateFixed,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { DESTINATION_CATEGORIES } from '../../config/appConfig';
import type { Destination, DestinationCategoryId, SuggestedAttraction } from '../../types/domain';
import { MAX_SUGGESTED_ATTRACTIONS } from '../../lib/firestoreValidation';
import { useAppState } from '../auth/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { LocationPickerMap, type PickedLocation } from '../admin/LocationPickerMap';
import {
  extractPlaceNameFromGoogleMapsUrl,
  haversineDistanceKm,
  inferCategoryFromPlaceText,
  isSafeExternalHttpsUrl,
  parseCoordsFromGoogleMapsUrl,
  SUBMISSION_CONFIRMATION_MESSAGE,
} from './placeSuggestionsLogic';
import { submitPlaceSuggestion } from './placeSuggestionsService';

interface SuggestPlaceModalProps {
  open: boolean;
  initialPlaceName?: string;
  onClose: () => void;
}

interface FormState {
  placeName: string;
  locationName: string;
  city: string;
  district: string;
  state: string;
  country: string;
  category: DestinationCategoryId;
  latitude: number;
  longitude: number;
  description: string;
  whyAdd: string;
  mapLink: string;
  submittedImageReference: string;
  optionalContactEmail: string;
  website: string; // hidden honeypot
}

const DEFAULT_COORDS = { latitude: 17.385, longitude: 78.4867 };

const INDIA_STATES_AND_UTS = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

function makeInitialForm(prefillName = ''): FormState {
  return {
    placeName: prefillName,
    locationName: '',
    city: '',
    district: '',
    state: '',
    country: 'India',
    category: 'hidden-gems',
    latitude: DEFAULT_COORDS.latitude,
    longitude: DEFAULT_COORDS.longitude,
    description: '',
    whyAdd: '',
    mapLink: '',
    submittedImageReference: '',
    optionalContactEmail: '',
    website: '',
  };
}

type SuggestionFlowMode = 'choose' | 'main' | 'attraction';

export function SuggestPlaceModal({
  open,
  initialPlaceName = '',
  onClose,
}: SuggestPlaceModalProps) {
  const { destinations } = useAppState();
  const { td, translateCategoryShort } = useLanguage();

  const [flowMode, setFlowMode] = useState<SuggestionFlowMode>('choose');
  const [mainDetailsUnlocked, setMainDetailsUnlocked] = useState(false);
  const [showMainMapPicker, setShowMainMapPicker] = useState(false);

  // Key Attraction mode state (Step 1: pick Main Destination, Step 2: paste link or search map, Step 3: edit auto-filled details)
  const [parentSearch, setParentSearch] = useState('');
  const [selectedParentDest, setSelectedParentDest] = useState<Destination | null>(null);
  const [attrDetailsUnlocked, setAttrDetailsUnlocked] = useState(false);
  const [attrBestTime, setAttrBestTime] = useState('');
  const [showAttrMapPicker, setShowAttrMapPicker] = useState(true);

  const [form, setForm] = useState<FormState>(() => makeInitialForm(initialPlaceName));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRefId, setSubmittedRefId] = useState<string | null>(null);
  const [submittedAttractionsCount, setSubmittedAttractionsCount] = useState(0);
  const [whatsappSent, setWhatsappSent] = useState<boolean | null>(null);

  const [quickAttractionName, setQuickAttractionName] = useState('');
  const [suggestedAttractions, setSuggestedAttractions] = useState<SuggestedAttraction[]>([]);
  const [expandedAttrId, setExpandedAttrId] = useState<string | null>(null);
  const [expandedMapAttrId, setExpandedMapAttrId] = useState<string | null>(null);

  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationFeedback, setLocationFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [coordsExtracted, setCoordsExtracted] = useState(false);
  const [autoFillingLink, setAutoFillingLink] = useState(false);
  const [autoFillPhotoLoading, setAutoFillPhotoLoading] = useState(false);
  const [autoPhotoSource, setAutoPhotoSource] = useState<string>('');
  const [linkStatus, setLinkStatus] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const lastAutoFilledUrlRef = useRef<string>('');

  const [copied, setCopied] = useState(false);
  const [imgPreviewFailed, setImgPreviewFailed] = useState(false);
  const nextAttrSeqRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    setFlowMode('choose');
    setMainDetailsUnlocked(false);
    setShowMainMapPicker(false);
    setParentSearch('');
    setSelectedParentDest(null);
    setAttrDetailsUnlocked(false);
    setAttrBestTime('');
    setShowAttrMapPicker(true);
    setForm(makeInitialForm(initialPlaceName));
    setQuickAttractionName('');
    setSuggestedAttractions([]);
    setExpandedAttrId(null);
    setExpandedMapAttrId(null);
    setShowMoreDetails(false);
    setLocating(false);
    setLocationFeedback(null);
    setCoordsExtracted(false);
    setAutoFillingLink(false);
    setAutoFillPhotoLoading(false);
    setAutoPhotoSource('');
    setLinkStatus(null);
    lastAutoFilledUrlRef.current = '';
    setSubmittedAttractionsCount(0);
    setWhatsappSent(null);
    setError(null);
    setSubmittedRefId(null);
    setCopied(false);
    setImgPreviewFailed(false);
  }, [open, initialPlaceName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setLocationFeedback({
        type: 'err',
        text: td('Location access is not supported in this browser. Type City and State manually.'),
      });
      return;
    }
    setLocating(true);
    setLocationFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setForm((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lng,
        }));
        void fetch(`/api/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`)
          .then(async (resp) => {
            if (!resp.ok) throw new Error('lookup failed');
            return (await resp.json()) as {
              city?: string;
              district?: string;
              state?: string;
              country?: string;
              locationName?: string;
            };
          })
          .then((geo) => {
            setForm((prev) => ({
              ...prev,
              city: geo.city || prev.city,
              district: geo.district || prev.district,
              state: geo.state || prev.state,
              country: geo.country || prev.country || 'India',
              locationName: geo.locationName || prev.locationName,
              latitude: lat,
              longitude: lng,
            }));
            setLocationFeedback({
              type: 'ok',
              text: `${td('Location detected')}: ${[geo.city, geo.state].filter(Boolean).join(', ') || `${lat.toFixed(4)}, ${lng.toFixed(4)}`}`,
            });
          })
          .catch(() => {
            setLocationFeedback({
              type: 'ok',
              text: `${td('GPS pin captured')} (${lat.toFixed(4)}, ${lng.toFixed(4)}). ${td('Enter City and State below.')}`,
            });
          })
          .finally(() => setLocating(false));
      },
      () => {
        setLocating(false);
        setLocationFeedback({
          type: 'err',
          text: td('Location permission was denied. You can just type City and State below.'),
        });
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  };

  const fetchPlaceInfoAndPhoto = async (
    name: string,
    city: string,
    state: string,
    options?: { overwriteDescription?: boolean; overwritePhoto?: boolean; silentIfEmpty?: boolean },
  ): Promise<{ foundPhoto: boolean; foundDescription: boolean }> => {
    const cleanName = name.trim();
    if (cleanName.length < 2) return { foundPhoto: false, foundDescription: false };
    setAutoFillPhotoLoading(true);
    try {
      const qs = new URLSearchParams({ name: cleanName, city: city.trim(), state: state.trim() });
      const resp = await fetch(`/api/place-info?${qs.toString()}`);
      let imageUrl: string | null = null;
      let attribution: string | null = null;
      let shortDescription: string | null = null;
      let title: string | null = null;

      if (resp.ok) {
        const data = (await resp.json()) as {
          title?: string | null;
          shortDescription?: string | null;
          imageUrl?: string | null;
          attribution?: string | null;
        };
        title = data.title ?? null;
        shortDescription = data.shortDescription ?? null;
        imageUrl = data.imageUrl ?? null;
        attribution = data.attribution ?? null;
      }

      if (!imageUrl) {
        const photoResp = await fetch(`/api/destination-photo?${qs.toString()}`);
        if (photoResp.ok) {
          const pData = (await photoResp.json()) as { imageUrl?: string | null; attribution?: string | null };
          imageUrl = pData.imageUrl ?? null;
          attribution = pData.attribution ?? null;
        }
      }

      let foundPhoto = false;
      let foundDescription = false;

      setForm((prev) => {
        const nextName = prev.placeName.trim() || title || cleanName;
        const guessedCat = inferCategoryFromPlaceText(nextName, shortDescription ?? prev.description);
        const nextCategory = prev.category === 'hidden-gems' && guessedCat ? guessedCat : prev.category;
        const nextDesc =
          (options?.overwriteDescription || !prev.description.trim()) && shortDescription
            ? shortDescription
            : prev.description;
        if (nextDesc !== prev.description) foundDescription = true;
        const shouldSetPhoto =
          Boolean(imageUrl) &&
          isSafeExternalHttpsUrl(imageUrl) &&
          (options?.overwritePhoto || !prev.submittedImageReference.trim());
        if (shouldSetPhoto) foundPhoto = true;

        return {
          ...prev,
          placeName: nextName,
          category: nextCategory,
          description: nextDesc,
          submittedImageReference: shouldSetPhoto && imageUrl ? imageUrl : prev.submittedImageReference,
        };
      });

      if (imageUrl && foundPhoto) {
        setImgPreviewFailed(false);
        setAutoPhotoSource(attribution ? `Wikimedia / Wikipedia · ${attribution}` : 'Wikimedia / Wikipedia');
      } else if (!options?.silentIfEmpty && !imageUrl) {
        setLinkStatus({
          type: 'info',
          text: td('No free public HD photo found for this exact name yet — you can paste a direct https:// photo URL below.'),
        });
      }

      return { foundPhoto, foundDescription };
    } catch {
      if (!options?.silentIfEmpty) {
        setLinkStatus({ type: 'err', text: td('Could not reach photo lookup right now.') });
      }
      return { foundPhoto: false, foundDescription: false };
    } finally {
      setAutoFillPhotoLoading(false);
    }
  };

  const handleAutoFillFromMapLink = async (rawInput?: string) => {
    const raw = (rawInput ?? form.mapLink).trim();
    if (!raw) {
      setLinkStatus({
        type: 'err',
        text: td('Paste a Google Maps link (e.g. maps.app.goo.gl/... or google.com/maps/place/...) or coordinates like 14.8154, 78.2856.'),
      });
      return;
    }

    setAutoFillingLink(true);
    setLinkStatus({ type: 'info', text: td('Reading map link and auto-filling place details & HD photo...') });
    lastAutoFilledUrlRef.current = raw;

    let lat: number | null = null;
    let lng: number | null = null;
    let urlPlaceName = '';
    let resolvedUrl = raw;

    // 1. Check plain "lat, lng"
    const plainMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (plainMatch) {
      const pLat = Number(plainMatch[1]);
      const pLng = Number(plainMatch[2]);
      if (Number.isFinite(pLat) && Number.isFinite(pLng) && pLat >= -90 && pLat <= 90 && pLng >= -180 && pLng <= 180) {
        lat = Number(pLat.toFixed(6));
        lng = Number(pLng.toFixed(6));
      }
    } else {
      // 2. Parse client-side first
      const localCoords = parseCoordsFromGoogleMapsUrl(raw);
      lat = localCoords?.latitude ?? null;
      lng = localCoords?.longitude ?? null;
      urlPlaceName = extractPlaceNameFromGoogleMapsUrl(raw);

      // 3. Expand shortened/redirect links via free server endpoint
      if ((!lat || !lng || !urlPlaceName) && raw.startsWith('https://')) {
        try {
          const resolveResp = await fetch(`/api/resolve-map-link?url=${encodeURIComponent(raw)}`);
          if (resolveResp.ok) {
            const resolved = (await resolveResp.json()) as {
              resolvedUrl?: string;
              latitude?: number | null;
              longitude?: number | null;
              placeName?: string;
            };
            resolvedUrl = resolved.resolvedUrl || resolvedUrl;
            if (typeof resolved.latitude === 'number' && typeof resolved.longitude === 'number') {
              lat = resolved.latitude;
              lng = resolved.longitude;
            }
            if (resolved.placeName) {
              urlPlaceName = resolved.placeName;
            }
          }
        } catch {
          // Continue with whatever we extracted client-side
        }
      }
    }

    if (lat === null || lng === null) {
      setAutoFillingLink(false);
      setLinkStatus({
        type: 'err',
        text: td('Could not extract coordinates from that link. Try a full Google Maps URL or "14.8154, 78.2856".'),
      });
      return;
    }

    setCoordsExtracted(true);
    let resolvedCity = '';
    let resolvedDistrict = '';
    let resolvedState = '';
    let resolvedCountry = 'India';
    let resolvedAddress = '';

    // 4. Free reverse geocode via OpenStreetMap Nominatim
    try {
      const geoResp = await fetch(`/api/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`);
      if (geoResp.ok) {
        const geo = (await geoResp.json()) as {
          city?: string;
          district?: string;
          state?: string;
          country?: string;
          locationName?: string;
        };
        resolvedCity = geo.city || '';
        resolvedDistrict = geo.district || geo.city || '';
        resolvedState = geo.state || '';
        resolvedCountry = geo.country || 'India';
        resolvedAddress = geo.locationName || '';
      }
    } catch {
      // Keep coords even if reverse-geocode times out
    }

    const finalName = urlPlaceName || resolvedCity || form.placeName.trim();
    const guessedCategory = inferCategoryFromPlaceText(finalName);

    setForm((prev) => ({
      ...prev,
      mapLink: resolvedUrl.startsWith('https://')
        ? resolvedUrl
        : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
      placeName: urlPlaceName || prev.placeName || resolvedCity,
      city: resolvedCity || prev.city,
      district: resolvedDistrict || resolvedCity || prev.district,
      state: resolvedState || prev.state,
      country: resolvedCountry || prev.country || 'India',
      locationName:
        resolvedAddress ||
        [finalName, resolvedCity, resolvedState, resolvedCountry].filter(Boolean).join(', ') ||
        prev.locationName,
      category: prev.category === 'hidden-gems' && guessedCategory ? guessedCategory : prev.category,
      latitude: lat!,
      longitude: lng!,
    }));

    // 5. Auto-fetch real Wikipedia description + HD photo from free Wikimedia / Wikipedia sources
    let photoFound = false;
    if (finalName.length >= 2) {
      const infoRes = await fetchPlaceInfoAndPhoto(finalName, resolvedCity, resolvedState, {
        overwritePhoto: true,
        overwriteDescription: false,
        silentIfEmpty: true,
      });
      photoFound = infoRes.foundPhoto;
    }

    setAutoFillingLink(false);
    if (flowMode === 'main') {
      setMainDetailsUnlocked(true);
    } else if (flowMode === 'attraction') {
      setAttrDetailsUnlocked(true);
      setShowAttrMapPicker(false);
    }
    const placeSummary = [finalName || null, resolvedCity && resolvedCity !== finalName ? resolvedCity : null, resolvedState || null]
      .filter(Boolean)
      .join(', ');
    setLinkStatus({
      type: 'ok',
      text: photoFound
        ? `${td('Auto-filled details & HD photo for')} ${placeSummary || `${lat.toFixed(4)}, ${lng.toFixed(4)}`}`
        : `${td('Auto-filled location details for')} ${placeSummary || `${lat.toFixed(4)}, ${lng.toFixed(4)}`}. ${td('No free public photo matched yet — you can paste a photo link below.')}`,
    });
  };

  const handleSelectParentDestination = (dest: Destination) => {
    setSelectedParentDest(dest);
    setParentSearch('');
    setAttrDetailsUnlocked(false);
    setShowAttrMapPicker(true);
    setLinkStatus(null);
    setError(null);
    setAutoPhotoSource('');
    setImgPreviewFailed(false);
    lastAutoFilledUrlRef.current = '';
    setForm((prev) => ({
      ...makeInitialForm(''),
      city: dest.city,
      district: dest.district || dest.city,
      state: dest.state,
      country: dest.country || 'India',
      category: dest.category,
      latitude: dest.latitude,
      longitude: dest.longitude,
      optionalContactEmail: prev.optionalContactEmail,
    }));
  };

  const handleResetFlowMode = () => {
    setFlowMode('choose');
    setMainDetailsUnlocked(false);
    setShowMainMapPicker(false);
    setSelectedParentDest(null);
    setAttrDetailsUnlocked(false);
    setShowAttrMapPicker(true);
    setLinkStatus(null);
    setLocationFeedback(null);
    setError(null);
  };

  const handleLocationPicked = (picked: PickedLocation) => {
    setLocationFeedback(null);
    const guessedCategory = inferCategoryFromPlaceText(picked.placeName);
    setForm((prev) => ({
      ...prev,
      placeName: flowMode === 'attraction' ? (picked.placeName || prev.placeName) : (prev.placeName.trim() ? prev.placeName : picked.placeName),
      locationName:
        picked.formattedAddress ||
        [picked.placeName, picked.city, picked.state].filter(Boolean).join(', ') ||
        prev.locationName,
      city: picked.city || prev.city || selectedParentDest?.city || '',
      district: picked.district || prev.district || selectedParentDest?.district || '',
      state: picked.state || prev.state || selectedParentDest?.state || '',
      country: picked.country || prev.country || selectedParentDest?.country || 'India',
      category: prev.category === 'hidden-gems' && guessedCategory ? guessedCategory : prev.category,
      latitude: picked.latitude,
      longitude: picked.longitude,
    }));

    if (flowMode === 'attraction') {
      setAttrDetailsUnlocked(true);
      setShowAttrMapPicker(false);
    }

    if (picked.placeName.trim().length >= 3) {
      void fetchPlaceInfoAndPhoto(
        picked.placeName,
        picked.city || selectedParentDest?.city || '',
        picked.state || selectedParentDest?.state || '',
        {
          overwritePhoto: flowMode === 'attraction',
          overwriteDescription: false,
          silentIfEmpty: true,
        },
      );
    }
  };

  const handleMapLinkChange = (nextUrl: string) => {
    const trimmed = nextUrl.trim();
    const parsed = parseCoordsFromGoogleMapsUrl(trimmed);
    setForm((prev) => ({
      ...prev,
      mapLink: nextUrl,
      ...(parsed ? { latitude: parsed.latitude, longitude: parsed.longitude } : {}),
    }));
    if (parsed) setCoordsExtracted(true);
    else setCoordsExtracted(false);

    // Auto-trigger full reverse-geocode + photo lookup when a Google Maps link is pasted
    const looksLikeMapLink =
      /^https:\/\/(maps\.app\.goo\.gl|goo\.gl|www\.google\.|google\.|maps\.google\.)/i.test(trimmed) ||
      /^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(trimmed);
    if (looksLikeMapLink && trimmed !== lastAutoFilledUrlRef.current) {
      void handleAutoFillFromMapLink(trimmed);
    }
  };

  const handleCopyRefId = () => {
    if (!submittedRefId) return;
    void navigator.clipboard?.writeText(submittedRefId).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleAddAttraction = (nameOverride?: string) => {
    const cleanName = (nameOverride ?? quickAttractionName).trim();
    nextAttrSeqRef.current += 1;
    const newId = `attr-${Date.now().toString(36)}-${nextAttrSeqRef.current}`;
    let added = false;

    setSuggestedAttractions((prev) => {
      if (prev.length >= MAX_SUGGESTED_ATTRACTIONS) return prev;
      added = true;
      return [
        ...prev,
        {
          id: newId,
          name: cleanName,
          category: form.category,
          shortDescription: '',
          locationName: '',
          latitude: form.latitude,
          longitude: form.longitude,
          bestVisitingTime: '',
          imageUrl: '',
        },
      ];
    });

    if (cleanName) {
      setQuickAttractionName('');
    } else if (added) {
      setExpandedAttrId(newId);
    }
  };

  const handleQuickAttractionKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (quickAttractionName.trim().length >= 2) {
        handleAddAttraction(quickAttractionName);
      }
    }
  };

  const handleUpdateAttraction = (id: string, patch: Partial<SuggestedAttraction>) => {
    setSuggestedAttractions((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const handleRemoveAttraction = (id: string) => {
    setSuggestedAttractions((prev) => prev.filter((item) => item.id !== id));
    if (expandedAttrId === id) setExpandedAttrId(null);
    if (expandedMapAttrId === id) setExpandedMapAttrId(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const isAttractionMode = flowMode === 'attraction';
    if (isAttractionMode && !selectedParentDest) {
      setError(td('Please select the main destination first.'));
      return;
    }

    if (form.placeName.trim().length < 2) {
      setError(
        isAttractionMode
          ? td('Please enter the key attraction name (at least 2 characters).')
          : td('Please enter the place name (at least 2 characters).'),
      );
      return;
    }
    const effectiveCity = form.city.trim() || selectedParentDest?.city || '';
    const effectiveState = form.state.trim() || selectedParentDest?.state || '';
    if (effectiveCity.length < 2) {
      setError(td('Please enter the city or district.'));
      return;
    }
    if (effectiveState.length < 2) {
      setError(td('Please enter the state or Union Territory.'));
      return;
    }
    const effectiveCountry = form.country.trim() || selectedParentDest?.country || 'India';
    const effectiveLocation =
      form.locationName.trim() ||
      [form.placeName.trim(), effectiveCity, effectiveState, effectiveCountry]
        .filter(Boolean)
        .join(', ');

    if (form.mapLink.trim() && !isSafeExternalHttpsUrl(form.mapLink)) {
      setError(td('Google Maps link must start with https://.'));
      return;
    }
    if (form.submittedImageReference.trim() && !isSafeExternalHttpsUrl(form.submittedImageReference)) {
      setError(td('Photograph link must be a valid https:// image URL.'));
      return;
    }

    // Build attractions array depending on flow mode
    let mergedAttractions: SuggestedAttraction[] = [];
    if (isAttractionMode && selectedParentDest) {
      mergedAttractions = [
        {
          id: `attr-${Date.now().toString(36)}-1`,
          name: form.placeName.trim(),
          category: form.category,
          shortDescription: form.description.trim().slice(0, 300),
          locationName: effectiveLocation,
          latitude: form.latitude,
          longitude: form.longitude,
          bestVisitingTime: attrBestTime.trim().slice(0, 120),
          imageUrl: form.submittedImageReference.trim(),
        },
      ];
    } else {
      mergedAttractions = [...suggestedAttractions];
      const pendingQuickName = quickAttractionName.trim();
      if (pendingQuickName.length >= 2 && mergedAttractions.length < MAX_SUGGESTED_ATTRACTIONS) {
        nextAttrSeqRef.current += 1;
        mergedAttractions.push({
          id: `attr-${Date.now().toString(36)}-${nextAttrSeqRef.current}`,
          name: pendingQuickName,
          category: form.category,
          shortDescription: '',
          locationName: '',
          latitude: form.latitude,
          longitude: form.longitude,
          bestVisitingTime: '',
          imageUrl: '',
        });
      }
    }

    const cleanedAttractions = mergedAttractions.filter((a) => a.name.trim().length > 0);
    for (const attr of cleanedAttractions) {
      if (attr.name.trim().length < 2) {
        setError(td('Each key attraction name must be at least 2 characters.'));
        return;
      }
      if (attr.imageUrl.trim() && !isSafeExternalHttpsUrl(attr.imageUrl)) {
        setError(td('Attraction photograph link must start with https://.'));
        return;
      }
    }

    const submitPlaceName =
      isAttractionMode && selectedParentDest
        ? `${form.placeName.trim()} (at ${selectedParentDest.name})`.slice(0, 140)
        : form.placeName;
    const submitWhyAdd =
      isAttractionMode && selectedParentDest
        ? `Key attraction for existing main destination: ${selectedParentDest.name} [parentId:${selectedParentDest.id}]${form.whyAdd.trim() ? ` — ${form.whyAdd.trim()}` : ''}`.slice(0, 600)
        : form.whyAdd;

    setSubmitting(true);
    const result = await submitPlaceSuggestion({
      placeName: submitPlaceName,
      locationName: effectiveLocation,
      city: effectiveCity,
      district: form.district || effectiveCity,
      state: effectiveState,
      country: effectiveCountry,
      category: form.category,
      latitude: form.latitude,
      longitude: form.longitude,
      description: form.description,
      whyAdd: submitWhyAdd,
      mapLink: form.mapLink,
      submittedImageReference: form.submittedImageReference,
      optionalContactEmail: form.optionalContactEmail,
      suggestedAttractions: cleanedAttractions,
      honeypot: form.website,
    });

    if (result.ok && result.suggestionId) {
      // Trigger server-side WhatsApp notification (never blocks or fails the saved submission)
      let notified = false;
      try {
        const notifyResp = await fetch('/api/notify/place-suggestion', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            suggestionId: result.suggestionId,
            placeName: submitPlaceName.trim(),
            category: form.category,
            city: effectiveCity,
            state: effectiveState,
            country: effectiveCountry,
            latitude: form.latitude,
            longitude: form.longitude,
            description: form.description.trim(),
            attractionNames: cleanedAttractions.map((a) => a.name.trim()),
            mapLink: form.mapLink.trim(),
          }),
        });
        if (notifyResp.ok) {
          const notifyData = (await notifyResp.json()) as { sent?: boolean };
          notified = notifyData.sent === true;
        }
      } catch {
        notified = false;
      }

      setSubmitting(false);
      setWhatsappSent(notified);
      setSubmittedAttractionsCount(cleanedAttractions.length);
      setSubmittedRefId(result.suggestionId);
    } else {
      setSubmitting(false);
      setError(td(result.error ?? 'Could not submit your suggestion right now. Please try again.'));
    }
  };

  const validImagePreview =
    form.submittedImageReference.trim().length > 0 &&
    isSafeExternalHttpsUrl(form.submittedImageReference) &&
    !imgPreviewFailed;

  const extraDetailsCount = [
    form.mapLink.trim(),
    form.submittedImageReference.trim(),
    form.locationName.trim(),
    form.whyAdd.trim(),
    form.optionalContactEmail.trim(),
  ].filter(Boolean).length;

  const filteredParentDestinations = (() => {
    const q = parentSearch.trim().toLowerCase();
    const list = q
      ? destinations.filter(
          (d) =>
            d.name.toLowerCase().includes(q) ||
            d.city.toLowerCase().includes(q) ||
            d.state.toLowerCase().includes(q),
        )
      : destinations;
    return list.slice(0, 12);
  })();

  const attrDistanceFromParentKm =
    selectedParentDest && flowMode === 'attraction'
      ? Number(
          haversineDistanceKm(
            selectedParentDest.latitude,
            selectedParentDest.longitude,
            form.latitude,
            form.longitude,
          ).toFixed(1),
        )
      : null;

  const showSubmitFooter =
    !submittedRefId &&
    ((flowMode === 'main' && mainDetailsUnlocked) ||
      (flowMode === 'attraction' && Boolean(selectedParentDest) && attrDetailsUnlocked));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="suggest-place-modal-title"
      data-testid="suggest-place-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-line bg-surface px-5 py-4 sm:px-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold">
              <MapPin className="h-3.5 w-3.5" />
              <span>{td('Quick Add · No Account Needed')}</span>
            </div>
            <h2
              id="suggest-place-modal-title"
              className="mt-0.5 font-display text-xl font-semibold text-ink sm:text-2xl"
            >
              {td('Suggest a Missing Place')}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {flowMode === 'choose'
                ? td('Choose whether to add a Main Destination or a Key Attraction inside an existing destination.')
                : flowMode === 'main'
                  ? td('Paste a Google Maps link to auto-fill details & photo, then review and edit if needed.')
                  : td('Select the main destination, then paste a map link or search on the map.')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={td('Close dialog')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-ink-muted transition-colors hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {submittedRefId ? (
            <div className="space-y-5 py-6 text-center" data-testid="suggest-place-confirmation">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="h-8 w-8" />
              </div>

              <div className="space-y-2">
                <h3 className="font-display text-xl font-semibold text-ink">
                  {td('Suggestion Received')}
                </h3>
                <p className="mx-auto max-w-lg text-sm leading-relaxed text-ink-muted">
                  {td(SUBMISSION_CONFIRMATION_MESSAGE)}
                </p>
              </div>

              {whatsappSent === true && (
                <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-300/70 bg-emerald-50 px-3.5 py-1.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>{td('WhatsApp notification sent to the TravelMate AI team.')}</span>
                </div>
              )}

              <div className="mx-auto max-w-sm rounded-xl border border-gold/40 bg-canvas p-4">
                <div className="text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
                  {td('Submission Reference ID')}
                </div>
                <div className="mt-1.5 flex items-center justify-center gap-2">
                  <code className="font-mono text-base font-semibold tracking-wide text-ink">
                    {submittedRefId}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyRefId}
                    aria-label={td('Copy reference ID')}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-ink-muted hover:text-ink"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="mx-auto flex max-w-md items-start gap-2.5 rounded-xl border border-line bg-surface-muted p-3.5 text-left text-xs text-ink-muted">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <p>
                  {td('Your suggestion is currently pending admin review and is not yet published on TravelMate AI.')}
                  {submittedAttractionsCount > 0 && (
                    <>
                      {' '}
                      <strong className="text-ink">
                        {submittedAttractionsCount} {td('key attraction(s) included for review.')}
                      </strong>
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setFlowMode('choose');
                    setMainDetailsUnlocked(false);
                    setShowMainMapPicker(false);
                    setSelectedParentDest(null);
                    setAttrDetailsUnlocked(false);
                    setAttrBestTime('');
                    setShowAttrMapPicker(true);
                    setParentSearch('');
                    setForm(makeInitialForm(''));
                    setQuickAttractionName('');
                    setSuggestedAttractions([]);
                    setExpandedAttrId(null);
                    setExpandedMapAttrId(null);
                    setSubmittedAttractionsCount(0);
                    setWhatsappSent(null);
                    setLocationFeedback(null);
                    setCoordsExtracted(false);
                    setLinkStatus(null);
                    setAutoPhotoSource('');
                    lastAutoFilledUrlRef.current = '';
                    setSubmittedRefId(null);
                    setError(null);
                  }}
                  className="rounded-lg border border-line bg-canvas px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
                >
                  {td('Add another place')}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-accent px-5 py-2 text-sm font-medium text-white hover:bg-accent-hover"
                >
                  {td('Done')}
                </button>
              </div>
            </div>
          ) : flowMode === 'choose' ? (
            <div className="space-y-4 py-2" data-testid="suggest-place-mode-picker">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <button
                  type="button"
                  data-testid="choose-main-destination-btn"
                  onClick={() => {
                    setFlowMode('main');
                    setMainDetailsUnlocked(false);
                    setShowMainMapPicker(false);
                    setLinkStatus(null);
                    setError(null);
                  }}
                  className="group flex flex-col items-start gap-3 rounded-2xl border border-line bg-canvas p-5 text-left transition-all hover:border-accent hover:bg-accent-soft/40"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent transition-colors group-hover:bg-accent group-hover:text-white">
                    <Compass className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-display text-base font-semibold text-ink">
                      {td('Main Destination')}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      {td('Add a new temple, fort, beach, hill station, waterfall, or hidden gem. Just paste the Google Maps link to auto-fill everything.')}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="choose-key-attraction-btn"
                  onClick={() => {
                    setFlowMode('attraction');
                    setSelectedParentDest(null);
                    setAttrDetailsUnlocked(false);
                    setShowAttrMapPicker(true);
                    setLinkStatus(null);
                    setError(null);
                  }}
                  className="group flex flex-col items-start gap-3 rounded-2xl border border-line bg-canvas p-5 text-left transition-all hover:border-gold hover:bg-gold/10"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold/15 text-gold transition-colors group-hover:bg-gold group-hover:text-white">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-display text-base font-semibold text-ink">
                      {td('Key Attraction Destination')}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                      {td('Add a specific spot inside an existing destination. Select the main destination first, then paste a link or search on the map.')}
                    </p>
                  </div>
                </button>
              </div>
              <p className="text-center text-[11px] text-ink-subtle">
                {td('All submissions go to the Admin for quick verification before appearing on TravelMate AI.')}
              </p>
            </div>
          ) : flowMode === 'attraction' ? (
            <form id="suggest-place-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {/* Hidden honeypot */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="suggest-place-website">Website</label>
                <input
                  id="suggest-place-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                />
              </div>

              <button
                type="button"
                onClick={handleResetFlowMode}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{td('Back to Main / Key Attraction')}</span>
              </button>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-300/70 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Step 1: Select the Main Destination */}
              {!selectedParentDest ? (
                <div className="space-y-3 rounded-xl border border-line bg-canvas/70 p-4">
                  <div className="text-xs font-semibold text-ink">
                    {td('Step 1: Select the Main Destination you want to add a key attraction to')}
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                    <input
                      type="text"
                      value={parentSearch}
                      onChange={(e) => setParentSearch(e.target.value)}
                      placeholder={td('Search main destination (e.g., Hampi, Tirumala, Charminar)...')}
                      autoFocus
                      className="h-10 w-full rounded-lg border border-line bg-surface pe-3 ps-9 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                    {filteredParentDestinations.length === 0 ? (
                      <p className="py-4 text-center text-xs text-ink-subtle">
                        {td('No matching main destination found. Try another name or add it as a Main Destination.')}
                      </p>
                    ) : (
                      filteredParentDestinations.map((dest) => (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() => handleSelectParentDestination(dest)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left text-xs transition-colors hover:border-accent hover:bg-accent-soft/40"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-ink">{td(dest.name)}</div>
                            <div className="truncate text-[11px] text-ink-muted">
                              {td(dest.city)}, {td(dest.state)}
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] font-medium text-accent-text">
                            {td('Select')} →
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Selected Main Destination Banner */}
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-gold/40 bg-gold/10 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-gold">
                        {td('Main Destination')}
                      </div>
                      <div className="truncate text-sm font-semibold text-ink">
                        {td(selectedParentDest.name)}{' '}
                        <span className="font-normal text-xs text-ink-muted">
                          · {td(selectedParentDest.city)}, {td(selectedParentDest.state)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedParentDest(null);
                        setAttrDetailsUnlocked(false);
                        setLinkStatus(null);
                      }}
                      className="shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent"
                    >
                      {td('Change')}
                    </button>
                  </div>

                  {/* Step 2: Paste Google Maps Link OR Search on Map */}
                  <div className="space-y-2 rounded-xl border border-accent/35 bg-accent-soft/40 p-3.5">
                    <label htmlFor="sug-attr-map-link" className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <Link2 className="h-3.5 w-3.5 text-accent" />
                      <span>{td('Paste Google Maps link to auto-fill details & photo')}</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="sug-attr-map-link"
                        type="text"
                        maxLength={500}
                        value={form.mapLink}
                        onChange={(e) => handleMapLinkChange(e.target.value)}
                        placeholder={td('Paste maps.app.goo.gl/... or google.com/maps/place/... or lat, lng')}
                        className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        data-testid="attr-autofill-map-link-btn"
                        disabled={autoFillingLink || !form.mapLink.trim()}
                        onClick={() => void handleAutoFillFromMapLink()}
                        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                      >
                        {autoFillingLink ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        <span>{autoFillingLink ? td('Filling...') : td('Auto-fill')}</span>
                      </button>
                    </div>
                    {linkStatus && (
                      <p
                        className={`text-[11px] font-medium ${
                          linkStatus.type === 'ok'
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : linkStatus.type === 'err'
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-ink-muted'
                        }`}
                      >
                        {linkStatus.text}
                      </p>
                    )}
                  </div>

                  {/* OR Search in Map */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                        {td('Or search & pick this attraction on the map')}
                      </span>
                      {attrDetailsUnlocked && (
                        <button
                          type="button"
                          onClick={() => setShowAttrMapPicker((v) => !v)}
                          className="text-[11px] font-medium text-accent-text hover:underline"
                        >
                          {showAttrMapPicker ? td('Hide map') : td('Adjust pin on map')}
                        </button>
                      )}
                    </div>
                    {(!attrDetailsUnlocked || showAttrMapPicker) && (
                      <LocationPickerMap
                        label="Search attraction on map"
                        value={{
                          placeName: form.placeName,
                          city: form.city || selectedParentDest.city,
                          district: form.district || selectedParentDest.district,
                          state: form.state || selectedParentDest.state,
                          country: form.country || selectedParentDest.country,
                          latitude: form.latitude,
                          longitude: form.longitude,
                        }}
                        anchorPoint={{
                          lat: selectedParentDest.latitude,
                          lng: selectedParentDest.longitude,
                          title: selectedParentDest.name,
                          subtitle: `${selectedParentDest.city}, ${selectedParentDest.state}`,
                        }}
                        catalog={destinations}
                        onChange={handleLocationPicked}
                        heightClass="h-48"
                      />
                    )}
                  </div>

                  {!attrDetailsUnlocked && (
                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => setAttrDetailsUnlocked(true)}
                        className="text-xs font-medium text-ink-muted underline-offset-2 hover:text-ink hover:underline"
                      >
                        {td('Or fill attraction details manually')}
                      </button>
                    </div>
                  )}

                  {/* Step 3: Auto-filled Editable Key Attraction Details */}
                  {attrDetailsUnlocked && (
                    <div className="space-y-3.5 rounded-xl border border-line bg-canvas/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          {td('Review & edit key attraction details')}
                        </span>
                        {attrDistanceFromParentKm !== null && Number.isFinite(attrDistanceFromParentKm) && (
                          <span className="rounded-full bg-surface px-2.5 py-0.5 font-mono text-[10px] text-ink-muted border border-line">
                            {attrDistanceFromParentKm} km {td('from')} {td(selectedParentDest.name)}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="sug-attr-name" className="mb-1 block text-xs font-semibold text-ink">
                            {td('Attraction name')} <span className="text-rose-500">*</span>
                          </label>
                          <input
                            id="sug-attr-name"
                            type="text"
                            required
                            maxLength={140}
                            value={form.placeName}
                            onChange={(e) => setForm({ ...form, placeName: e.target.value })}
                            placeholder={td('e.g., Vithala Temple Stone Chariot')}
                            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink focus:border-accent focus:outline-none"
                          />
                        </div>
                        <div>
                          <label htmlFor="sug-attr-category" className="mb-1 block text-xs font-semibold text-ink">
                            {td('Category')}
                          </label>
                          <select
                            id="sug-attr-category"
                            value={form.category}
                            onChange={(e) => setForm({ ...form, category: e.target.value as DestinationCategoryId })}
                            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink focus:border-accent focus:outline-none"
                          >
                            {DESTINATION_CATEGORIES.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {translateCategoryShort(cat.id, cat.label)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="sug-attr-best-time" className="mb-1 block text-[11px] font-medium text-ink-muted">
                            {td('Best visiting time (optional)')}
                          </label>
                          <input
                            id="sug-attr-best-time"
                            type="text"
                            maxLength={120}
                            value={attrBestTime}
                            onChange={(e) => setAttrBestTime(e.target.value)}
                            placeholder={td('e.g., Sunrise, Morning, Evening')}
                            className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink"
                          />
                        </div>
                        <div>
                          <label htmlFor="sug-attr-city" className="mb-1 block text-[11px] font-medium text-ink-muted">
                            {td('City / District')}
                          </label>
                          <input
                            id="sug-attr-city"
                            type="text"
                            maxLength={80}
                            value={form.city}
                            onChange={(e) => setForm({ ...form, city: e.target.value })}
                            className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink"
                          />
                        </div>
                      </div>

                      {/* HD Photo Preview */}
                      <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3 sm:flex-row sm:items-center">
                        {validImagePreview ? (
                          <img
                            src={form.submittedImageReference.trim()}
                            alt={form.placeName || td('Attraction photograph')}
                            referrerPolicy="no-referrer"
                            onError={() => setImgPreviewFailed(true)}
                            className="h-18 w-24 shrink-0 rounded-md border border-line object-cover"
                          />
                        ) : (
                          <div className="flex h-18 w-24 shrink-0 items-center justify-center rounded-md border border-dashed border-line bg-canvas text-ink-subtle">
                            {autoFillPhotoLoading ? (
                              <Loader2 className="h-4 w-4 animate-spin text-accent" />
                            ) : (
                              <ImageIcon className="h-4 w-4" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-ink">
                              {td('Attraction photo (auto-fetched)')}
                            </span>
                            <button
                              type="button"
                              disabled={autoFillPhotoLoading || form.placeName.trim().length < 2}
                              onClick={() =>
                                void fetchPlaceInfoAndPhoto(
                                  form.placeName,
                                  form.city || selectedParentDest.city,
                                  form.state || selectedParentDest.state,
                                  { overwritePhoto: true, overwriteDescription: false },
                                )
                              }
                              className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-text hover:bg-accent hover:text-white disabled:opacity-50"
                            >
                              {autoFillPhotoLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                              <span>{validImagePreview ? td('Refresh') : td('Find HD photo')}</span>
                            </button>
                          </div>
                          <input
                            type="url"
                            maxLength={500}
                            value={form.submittedImageReference}
                            onChange={(e) => {
                              setImgPreviewFailed(false);
                              setAutoPhotoSource('');
                              setForm({ ...form, submittedImageReference: e.target.value });
                            }}
                            placeholder="https://..."
                            className="h-8 w-full rounded-md border border-line bg-canvas px-2.5 text-[11px] text-ink"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="sug-attr-desc" className="mb-1 block text-[11px] font-medium text-ink-muted">
                          {td('Short description / highlight')}
                        </label>
                        <textarea
                          id="sug-attr-desc"
                          rows={2}
                          maxLength={1200}
                          value={form.description}
                          onChange={(e) => setForm({ ...form, description: e.target.value })}
                          placeholder={td('Auto-filled from Wikipedia or add what makes this spot special')}
                          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </form>
          ) : (
            <form id="suggest-place-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {/* Hidden honeypot for basic spam filtering */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="suggest-place-website">Website</label>
                <input
                  id="suggest-place-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                />
              </div>

              <button
                type="button"
                onClick={handleResetFlowMode}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{td('Back to Main / Key Attraction')}</span>
              </button>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-300/70 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* 1-Step Paste Google Maps Link -> Auto-fills details + HD photo */}
              <div className="space-y-2 rounded-xl border border-accent/35 bg-accent-soft/40 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="sug-map-link-top" className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Link2 className="h-3.5 w-3.5 text-accent" />
                    <span>{td('Paste Google Maps link to auto-fill details & photo')}</span>
                  </label>
                  <span className="text-[10px] font-medium uppercase tracking-wide text-accent-text">
                    {td('Auto-fill')}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    id="sug-map-link-top"
                    type="text"
                    maxLength={500}
                    autoFocus={!mainDetailsUnlocked}
                    value={form.mapLink}
                    onChange={(e) => handleMapLinkChange(e.target.value)}
                    placeholder={td('Paste maps.app.goo.gl/... or google.com/maps/place/... or lat, lng')}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    data-testid="autofill-map-link-btn"
                    disabled={autoFillingLink || !form.mapLink.trim()}
                    onClick={() => void handleAutoFillFromMapLink()}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
                  >
                    {autoFillingLink ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>{autoFillingLink ? td('Filling...') : td('Auto-fill')}</span>
                  </button>
                </div>
                {linkStatus && (
                  <p
                    className={`text-[11px] font-medium ${
                      linkStatus.type === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : linkStatus.type === 'err'
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-ink-muted'
                    }`}
                  >
                    {linkStatus.text}
                  </p>
                )}
              </div>

              {!mainDetailsUnlocked ? (
                <div className="py-2 text-center">
                  <button
                    type="button"
                    onClick={() => setMainDetailsUnlocked(true)}
                    className="text-xs font-medium text-ink-muted underline-offset-2 hover:text-ink hover:underline"
                  >
                    {td("Don't have a map link? Enter details manually")}
                  </button>
                </div>
              ) : (
              <>
              {/* Optional map pin adjuster (hidden by default so auto-filled details stay clean) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-ink-muted">
                    {td('Review or edit any auto-filled detail below. Admin receives a real-time notification to verify and publish.')}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowMainMapPicker((v) => !v)}
                    className="shrink-0 text-[11px] font-medium text-accent-text hover:underline"
                  >
                    {showMainMapPicker ? td('Hide map') : td('Adjust pin on map')}
                  </button>
                </div>
                {showMainMapPicker && (
                  <LocationPickerMap
                    label="Adjust location on map"
                    value={{
                      placeName: form.placeName,
                      city: form.city,
                      district: form.district,
                      state: form.state,
                      country: form.country,
                      latitude: form.latitude,
                      longitude: form.longitude,
                    }}
                    catalog={destinations}
                    onChange={handleLocationPicked}
                    heightClass="h-44"
                  />
                )}
              </div>

              {/* Step 1: Ultra-simple required fields */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="sug-place-name" className="mb-1 block text-xs font-semibold text-ink">
                    {td('Place name')} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="sug-place-name"
                    type="text"
                    required
                    maxLength={140}
                    autoFocus
                    value={form.placeName}
                    onChange={(e) => setForm({ ...form, placeName: e.target.value })}
                    placeholder={td('e.g., Gandikota Fort, Bogatha Waterfall')}
                    className="h-11 w-full rounded-xl border border-line bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="sug-category" className="mb-1 block text-xs font-semibold text-ink">
                    {td('Category')} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    id="sug-category"
                    required
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as DestinationCategoryId })}
                    className="h-11 w-full rounded-xl border border-line bg-canvas px-3 text-sm text-ink focus:border-accent focus:outline-none"
                  >
                    {DESTINATION_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {translateCategoryShort(cat.id, cat.label)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Location row + 1-tap GPS */}
              <div className="space-y-2 rounded-xl border border-line bg-canvas/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    {td('Where is this place?')} <span className="text-rose-500">*</span>
                  </span>
                  <button
                    type="button"
                    data-testid="use-my-location-btn"
                    onClick={handleUseMyLocation}
                    disabled={locating}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-text transition-colors hover:border-accent hover:bg-accent hover:text-white disabled:opacity-60"
                  >
                    {locating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <LocateFixed className="h-3.5 w-3.5" />
                    )}
                    <span>{locating ? td('Finding location...') : td('Use my location')}</span>
                  </button>
                </div>

                {locationFeedback && (
                  <p
                    className={`text-[11px] font-medium ${
                      locationFeedback.type === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {locationFeedback.text}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="sug-city" className="mb-1 block text-[11px] font-medium text-ink-muted">
                      {td('City or district')} <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="sug-city"
                      type="text"
                      required
                      maxLength={80}
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      placeholder={td('e.g., Kadapa, Tirupati, Mulugu')}
                      className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="sug-state" className="mb-1 block text-[11px] font-medium text-ink-muted">
                      {td('State or UT')} <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="sug-state"
                      list="india-states-datalist"
                      type="text"
                      required
                      maxLength={80}
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      placeholder={td('e.g., Andhra Pradesh')}
                      className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                    />
                    <datalist id="india-states-datalist">
                      {INDIA_STATES_AND_UTS.map((st) => (
                        <option key={st} value={st} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>

              {/* Auto-fetched HD Photo Preview + 1-click Find Photo */}
              <div className="flex flex-col gap-3 rounded-xl border border-line bg-canvas/70 p-3.5 sm:flex-row sm:items-center">
                {validImagePreview ? (
                  <img
                    src={form.submittedImageReference.trim()}
                    alt={form.placeName || td('Auto-fetched place photograph')}
                    referrerPolicy="no-referrer"
                    onError={() => setImgPreviewFailed(true)}
                    className="h-20 w-28 shrink-0 rounded-lg border border-line object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-28 shrink-0 items-center justify-center rounded-lg border border-dashed border-line bg-surface text-ink-subtle">
                    {autoFillPhotoLoading ? (
                      <Loader2 className="h-5 w-5 animate-spin text-accent" />
                    ) : (
                      <ImageIcon className="h-5 w-5" />
                    )}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      {td('Place photograph (auto-fetched)')}
                    </span>
                    <button
                      type="button"
                      disabled={autoFillPhotoLoading || form.placeName.trim().length < 2}
                      onClick={() =>
                        void fetchPlaceInfoAndPhoto(form.placeName, form.city, form.state, {
                          overwritePhoto: true,
                          overwriteDescription: false,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-text hover:bg-accent hover:text-white disabled:opacity-50"
                    >
                      {autoFillPhotoLoading ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      <span>{validImagePreview ? td('Refresh HD photo') : td('Find HD photo')}</span>
                    </button>
                  </div>
                  <input
                    type="url"
                    maxLength={500}
                    value={form.submittedImageReference}
                    onChange={(e) => {
                      setImgPreviewFailed(false);
                      setAutoPhotoSource('');
                      setForm({ ...form, submittedImageReference: e.target.value });
                    }}
                    placeholder={td('Auto-filled from Wikimedia/Wikipedia or paste https:// image URL')}
                    className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                  <p className="truncate text-[10px] text-ink-subtle">
                    {validImagePreview
                      ? autoPhotoSource || td('Photo preview loaded.')
                      : td('Uses free public Wikipedia & Wikimedia Commons photos (no paid API key required).')}
                  </p>
                </div>
              </div>

              {/* Short optional note */}
              <div>
                <label htmlFor="sug-desc" className="mb-1 block text-xs font-medium text-ink-muted">
                  {td('Short note (optional)')}
                </label>
                <textarea
                  id="sug-desc"
                  rows={2}
                  maxLength={1200}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder={td('What makes this place special?')}
                  className="w-full rounded-xl border border-line bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                />
              </div>

              {/* Fast Key Attractions Quick-Add */}
              <div className="space-y-2.5 rounded-xl border border-line bg-canvas/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <Sparkles className="h-3.5 w-3.5 text-gold" />
                    <span>{td('Key attractions inside/nearby (optional)')}</span>
                  </div>
                  <span className="font-mono text-[11px] text-ink-subtle">
                    {suggestedAttractions.length}/{MAX_SUGGESTED_ATTRACTIONS}
                  </span>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    data-testid="quick-attraction-input"
                    maxLength={140}
                    disabled={suggestedAttractions.length >= MAX_SUGGESTED_ATTRACTIONS}
                    value={quickAttractionName}
                    onChange={(e) => setQuickAttractionName(e.target.value)}
                    onKeyDown={handleQuickAttractionKeyDown}
                    placeholder={td('Type attraction name (e.g., Sunrise Viewpoint) & press Add')}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none disabled:opacity-50"
                  />
                  <button
                    type="button"
                    data-testid="add-suggested-attraction-btn"
                    disabled={suggestedAttractions.length >= MAX_SUGGESTED_ATTRACTIONS}
                    onClick={() => handleAddAttraction()}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-accent/40 bg-accent-soft px-3 text-xs font-semibold text-accent-text transition-colors hover:border-accent hover:bg-accent hover:text-white disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{td('Add')}</span>
                  </button>
                </div>

                {suggestedAttractions.length > 0 && (
                  <div className="space-y-2 pt-1">
                    {suggestedAttractions.map((attr, idx) => {
                      const isExpanded = expandedAttrId === attr.id;
                      const isMapOpen = expandedMapAttrId === attr.id;
                      const distKm = Number(
                        haversineDistanceKm(
                          form.latitude,
                          form.longitude,
                          attr.latitude,
                          attr.longitude,
                        ).toFixed(1),
                      );
                      return (
                        <div
                          key={attr.id}
                          data-testid={`suggested-attraction-card-${idx}`}
                          className="rounded-lg border border-line bg-surface p-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-muted font-mono text-[10px] font-semibold text-ink-muted">
                              {idx + 1}
                            </span>
                            <input
                              type="text"
                              required
                              maxLength={140}
                              value={attr.name}
                              onChange={(e) => handleUpdateAttraction(attr.id, { name: e.target.value })}
                              placeholder={td('Attraction name')}
                              className="h-8 min-w-0 flex-1 rounded-md border border-line bg-canvas px-2.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setExpandedAttrId(isExpanded ? null : attr.id)}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-line bg-canvas px-2 text-[11px] font-medium text-ink-muted hover:text-ink"
                            >
                              {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                              <span className="hidden sm:inline">{td('Details')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveAttraction(attr.id)}
                              aria-label={td('Remove attraction')}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-canvas text-ink-subtle hover:border-rose-300 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="mt-2.5 space-y-2.5 border-t border-line/70 pt-2.5">
                              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                <div>
                                  <label className="mb-1 block text-[11px] text-ink-muted">{td('Category')}</label>
                                  <select
                                    value={attr.category}
                                    onChange={(e) =>
                                      handleUpdateAttraction(attr.id, {
                                        category: e.target.value as DestinationCategoryId,
                                      })
                                    }
                                    className="h-8 w-full rounded-md border border-line bg-canvas px-2 text-xs text-ink"
                                  >
                                    {DESTINATION_CATEGORIES.map((cat) => (
                                      <option key={cat.id} value={cat.id}>
                                        {translateCategoryShort(cat.id, cat.label)}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="mb-1 block text-[11px] text-ink-muted">{td('Best visiting time')}</label>
                                  <input
                                    type="text"
                                    maxLength={120}
                                    value={attr.bestVisitingTime}
                                    onChange={(e) =>
                                      handleUpdateAttraction(attr.id, { bestVisitingTime: e.target.value })
                                    }
                                    placeholder={td('e.g., Sunrise, Morning')}
                                    className="h-8 w-full rounded-md border border-line bg-canvas px-2.5 text-xs text-ink"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-[11px] text-ink-muted">{td('Short description')}</label>
                                  <input
                                    type="text"
                                    maxLength={300}
                                    value={attr.shortDescription}
                                    onChange={(e) =>
                                      handleUpdateAttraction(attr.id, { shortDescription: e.target.value })
                                    }
                                    placeholder={td('Optional tip or highlight')}
                                    className="h-8 w-full rounded-md border border-line bg-canvas px-2.5 text-xs text-ink"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-[11px] text-ink-muted">{td('Photo URL (https://)')}</label>
                                  <input
                                    type="url"
                                    maxLength={500}
                                    value={attr.imageUrl}
                                    onChange={(e) =>
                                      handleUpdateAttraction(attr.id, { imageUrl: e.target.value })
                                    }
                                    placeholder="https://..."
                                    className="h-8 w-full rounded-md border border-line bg-canvas px-2.5 text-xs text-ink"
                                  />
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-[10px] text-ink-subtle">
                                  {attr.latitude.toFixed(4)}, {attr.longitude.toFixed(4)}
                                  {Number.isFinite(distKm) && distKm > 0.1 && ` · ${distKm} km ${td('from main place')}`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setExpandedMapAttrId(isMapOpen ? null : attr.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-line bg-canvas px-2 py-1 text-[11px] font-medium text-ink-muted hover:border-accent hover:text-accent-text"
                                >
                                  <MapPin className="h-3 w-3" />
                                  <span>{isMapOpen ? td('Hide map') : td('Pick map pin')}</span>
                                </button>
                              </div>
                              {isMapOpen && (
                                <LocationPickerMap
                                  label="Pin exact attraction location"
                                  value={{
                                    placeName: attr.name,
                                    city: form.city,
                                    district: form.district,
                                    state: form.state,
                                    country: form.country,
                                    latitude: attr.latitude,
                                    longitude: attr.longitude,
                                  }}
                                  catalog={destinations}
                                  onChange={(picked) =>
                                    handleUpdateAttraction(attr.id, {
                                      name: attr.name.trim() ? attr.name : picked.placeName,
                                      locationName:
                                        picked.formattedAddress || picked.placeName || attr.locationName,
                                      latitude: picked.latitude,
                                      longitude: picked.longitude,
                                    })
                                  }
                                  heightClass="h-44"
                                />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Collapsible Optional Extra Details */}
              <div className="overflow-hidden rounded-xl border border-line bg-canvas/40">
                <button
                  type="button"
                  data-testid="toggle-more-details-btn"
                  onClick={() => setShowMoreDetails((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  <span className="inline-flex items-center gap-2">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-gold" />
                    <span>{td('Add map pin, photo link, or more details (optional)')}</span>
                    {extraDetailsCount > 0 && (
                      <span className="rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] text-accent-text">
                        {extraDetailsCount}
                      </span>
                    )}
                  </span>
                  {showMoreDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>

                {showMoreDetails && (
                  <div className="space-y-4 border-t border-line p-3.5">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="sug-map-link" className="mb-1 block text-xs font-medium text-ink-muted">
                          {td('Google Maps link (https://)')}
                        </label>
                        <input
                          id="sug-map-link"
                          type="url"
                          maxLength={500}
                          value={form.mapLink}
                          onChange={(e) => handleMapLinkChange(e.target.value)}
                          placeholder="https://maps.google.com/..."
                          className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                        />
                        {coordsExtracted && (
                          <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            {td('Coordinates auto-filled from Google Maps link!')}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="sug-image" className="mb-1 block text-xs font-medium text-ink-muted">
                          {td('Photo URL (https://)')}
                        </label>
                        <input
                          id="sug-image"
                          type="url"
                          maxLength={500}
                          value={form.submittedImageReference}
                          onChange={(e) => {
                            setImgPreviewFailed(false);
                            setForm({ ...form, submittedImageReference: e.target.value });
                          }}
                          placeholder="https://..."
                          className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                        />
                      </div>
                    </div>

                    {form.submittedImageReference.trim() && (
                      <div className="flex items-center gap-3 rounded-lg border border-line bg-surface p-2">
                        {validImagePreview ? (
                          <img
                            src={form.submittedImageReference.trim()}
                            alt={form.placeName || td('Submitted photograph preview')}
                            referrerPolicy="no-referrer"
                            onError={() => setImgPreviewFailed(true)}
                            className="h-14 w-20 shrink-0 rounded-md object-cover"
                          />
                        ) : (
                          <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-md bg-surface-muted text-ink-subtle">
                            <ImageIcon className="h-4 w-4" />
                          </div>
                        )}
                        <p className="text-[11px] text-ink-muted">
                          {validImagePreview
                            ? td('Photo link preview loaded.')
                            : td('Enter a direct https:// image URL to preview.')}
                        </p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="sug-location-name" className="mb-1 block text-xs font-medium text-ink-muted">
                          {td('Address / landmark label')}
                        </label>
                        <input
                          id="sug-location-name"
                          type="text"
                          maxLength={200}
                          value={form.locationName}
                          onChange={(e) => setForm({ ...form, locationName: e.target.value })}
                          placeholder={td('Auto-filled if left blank')}
                          className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle"
                        />
                      </div>
                      <div>
                        <label htmlFor="sug-country" className="mb-1 block text-xs font-medium text-ink-muted">
                          {td('Country')}
                        </label>
                        <input
                          id="sug-country"
                          type="text"
                          maxLength={80}
                          value={form.country}
                          onChange={(e) => setForm({ ...form, country: e.target.value })}
                          placeholder="India"
                          className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="sug-why" className="mb-1 block text-xs font-medium text-ink-muted">
                        {td('Why should we add this place?')}
                      </label>
                      <input
                        id="sug-why"
                        type="text"
                        maxLength={600}
                        value={form.whyAdd}
                        onChange={(e) => setForm({ ...form, whyAdd: e.target.value })}
                        placeholder={td('Best season tip or local significance')}
                        className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle"
                      />
                    </div>

                    <div>
                      <label htmlFor="sug-email" className="mb-1 block text-xs font-medium text-ink-muted">
                        {td('Contact email (optional)')}
                      </label>
                      <input
                        id="sug-email"
                        type="email"
                        maxLength={200}
                        value={form.optionalContactEmail}
                        onChange={(e) => setForm({ ...form, optionalContactEmail: e.target.value })}
                        placeholder={td('Only if you want follow-up clarification')}
                        className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle"
                      />
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-ink-subtle">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>{td('Private: visible only to verified administrators.')}</span>
                      </p>
                    </div>
                  </div>
                )}
              </div>
              </>
              )}
            </form>
          )}
        </div>

        {/* Footer actions */}
        {showSubmitFooter && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3.5 sm:px-6">
            <span className="font-mono text-[11px] text-ink-subtle">
              {form.latitude.toFixed(4)}, {form.longitude.toFixed(4)}
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-line bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
              >
                {td('Cancel')}
              </button>
              <button
                type="submit"
                form="suggest-place-form"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {submitting
                    ? td('Submitting...')
                    : flowMode === 'attraction'
                      ? td('Submit Key Attraction')
                      : td('Submit Place')}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
