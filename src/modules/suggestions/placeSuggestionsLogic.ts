import type {
  Attraction,
  Destination,
  DestinationCategoryId,
  DestinationType,
  PlaceSuggestion,
  PlaceSuggestionDuplicateMatch,
  PlaceSuggestionStatus,
  SuggestedAttraction,
} from '../../types/domain';
import { inferIndiaRegionFromState, isSafeImageAssetUrl } from '../attractions/attractionsLogic.ts';

export const SUBMISSION_CONFIRMATION_MESSAGE =
  'Thank you for helping TravelMate AI discover new places! Your suggestion has been submitted for verification.';

export const SUGGESTION_COOLDOWN_MS = 15_000;

/**
 * Generates a unique, human-readable Firestore-safe reference ID (e.g., TM-SUG-20261225-A7F3K9).
 */
export function generateSuggestionRefId(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      suffix += alphabet[buf[0] % alphabet.length];
    } else {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `TM-SUG-${y}${m}${d}-${suffix}`;
}

export function normalizePlaceKey(value: string | undefined | null): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isSafeExternalHttpsUrl(raw: string | undefined | null): boolean {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function shareSignificantToken(a: string, b: string): boolean {
  const stopWords = new Set(['the', 'of', 'in', 'at', 'and', 'to', 'for', 'temple', 'beach', 'lake', 'fort', 'hill', 'park', 'falls', 'waterfall', 'point', 'view']);
  const tokensA = new Set(a.split(' ').filter((t) => t.length >= 3 && !stopWords.has(t)));
  const tokensB = b.split(' ').filter((t) => t.length >= 3 && !stopWords.has(t));
  if (tokensA.size === 0 || tokensB.length === 0) {
    return a === b;
  }
  return tokensB.some((t) => tokensA.has(t));
}

/**
 * Checks a community suggestion against existing catalog destinations to flag likely duplicates.
 */
export function findDuplicateDestinations(
  suggestion: Pick<PlaceSuggestion, 'placeName' | 'city' | 'state' | 'latitude' | 'longitude'>,
  destinations: Destination[],
  proximityThresholdKm = 2.5,
): PlaceSuggestionDuplicateMatch[] {
  const sugName = normalizePlaceKey(suggestion.placeName);
  const sugCity = normalizePlaceKey(suggestion.city);
  if (!sugName) return [];

  const matches: PlaceSuggestionDuplicateMatch[] = [];

  for (const dest of destinations) {
    const destName = normalizePlaceKey(dest.name);
    const destCity = normalizePlaceKey(dest.city);
    const distanceKm = Number(
      haversineDistanceKm(suggestion.latitude, suggestion.longitude, dest.latitude, dest.longitude).toFixed(2),
    );

    if (destName === sugName && destCity === sugCity && sugCity.length > 0) {
      matches.push({
        destinationId: dest.id,
        name: dest.name,
        city: dest.city,
        state: dest.state,
        distanceKm,
        reason: 'exact-name-and-city',
      });
      continue;
    }

    if (destName === sugName) {
      matches.push({
        destinationId: dest.id,
        name: dest.name,
        city: dest.city,
        state: dest.state,
        distanceKm,
        reason: 'same-name',
      });
      continue;
    }

    if (
      Number.isFinite(distanceKm) &&
      distanceKm <= proximityThresholdKm &&
      (destName.includes(sugName) || sugName.includes(destName) || shareSignificantToken(sugName, destName))
    ) {
      matches.push({
        destinationId: dest.id,
        name: dest.name,
        city: dest.city,
        state: dest.state,
        distanceKm,
        reason: 'nearby-similar-name',
      });
    }
  }

  const priority = {
    'exact-name-and-city': 0,
    'same-name': 1,
    'nearby-similar-name': 2,
  };
  return matches.sort((a, b) => priority[a.reason] - priority[b.reason] || a.distanceKm - b.distanceKm);
}

export interface SuggestionStats {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  duplicate: number;
}

export function computeSuggestionStats(suggestions: PlaceSuggestion[]): SuggestionStats {
  const stats: SuggestionStats = {
    total: suggestions.length,
    pending: 0,
    approved: 0,
    rejected: 0,
    duplicate: 0,
  };
  for (const s of suggestions) {
    if (s.status === 'pending') stats.pending += 1;
    else if (s.status === 'approved') stats.approved += 1;
    else if (s.status === 'rejected') stats.rejected += 1;
    else if (s.status === 'duplicate') stats.duplicate += 1;
  }
  return stats;
}

export interface PlaceSuggestionFilters {
  status: PlaceSuggestionStatus | 'all';
  category: DestinationCategoryId | 'all';
  state: string;
  city: string;
  query: string;
}

export function filterPlaceSuggestions(
  suggestions: PlaceSuggestion[],
  filters: PlaceSuggestionFilters,
): PlaceSuggestion[] {
  const q = filters.query.trim().toLowerCase();
  const stateFilter = filters.state.trim().toLowerCase();
  const cityFilter = filters.city.trim().toLowerCase();

  return suggestions.filter((item) => {
    if (filters.status !== 'all' && item.status !== filters.status) return false;
    if (filters.category !== 'all' && item.category !== filters.category) return false;
    if (stateFilter && stateFilter !== 'all' && item.state.toLowerCase() !== stateFilter) return false;
    if (cityFilter && cityFilter !== 'all') {
      const matchesCity = item.city.toLowerCase() === cityFilter;
      const matchesDistrict = item.district.toLowerCase() === cityFilter;
      if (!matchesCity && !matchesDistrict) return false;
    }
    if (!q) return true;
    return (
      item.placeName.toLowerCase().includes(q) ||
      item.city.toLowerCase().includes(q) ||
      item.district.toLowerCase().includes(q) ||
      item.state.toLowerCase().includes(q) ||
      item.locationName.toLowerCase().includes(q) ||
      item.suggestionId.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });
}

export function inferDestinationTypeFromCategory(category: DestinationCategoryId): DestinationType {
  switch (category) {
    case 'temples-spiritual':
      return 'Spiritual';
    case 'beaches-islands':
      return 'Coastal';
    case 'historical-monuments':
    case 'forts-palaces':
    case 'museums':
      return 'Heritage';
    case 'waterfalls':
    case 'hill-stations':
    case 'mountains-valleys':
    case 'forests-parks':
    case 'wildlife':
    case 'lakes-rivers':
      return 'Nature';
    case 'adventure':
      return 'Adventure';
    case 'shopping':
    case 'food-streets':
      return 'Urban';
    default:
      return 'Leisure';
  }
}

export function slugifyPlaceName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'community-place';
}

/**
 * Promotes a verified community suggestion into a full Destination record ready for publishing.
 */
export function buildDestinationFromSuggestion(
  suggestion: PlaceSuggestion,
  adminUid: string,
  options?: { status?: 'published' | 'draft'; nowIso?: string; existingIds?: Set<string> },
): Destination {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const baseSlug = slugifyPlaceName(suggestion.placeName);
  let id = baseSlug;
  if (options?.existingIds?.has(id)) {
    id = `${baseSlug}-${suggestion.suggestionId.slice(-4).toLowerCase()}`;
  }

  const safeImage =
    suggestion.submittedImageReference && isSafeImageAssetUrl(suggestion.submittedImageReference)
      ? suggestion.submittedImageReference
      : undefined;

  const shortDescSource =
    suggestion.description.trim() ||
    suggestion.whyAdd.trim() ||
    `${suggestion.placeName} in ${suggestion.city}, ${suggestion.state}.`;
  const shortDescription =
    shortDescSource.length > 180 ? `${shortDescSource.slice(0, 177).trim()}...` : shortDescSource;

  const fullDescParts = [
    suggestion.description.trim(),
    suggestion.whyAdd.trim() ? `Community note: ${suggestion.whyAdd.trim()}` : '',
  ].filter(Boolean);

  return {
    id,
    slug: id,
    name: suggestion.placeName.trim(),
    country: suggestion.country.trim() || 'India',
    state: suggestion.state.trim(),
    district: suggestion.district.trim(),
    city: suggestion.city.trim(),
    region:
      (suggestion.country || 'India').toLowerCase() === 'india'
        ? inferIndiaRegionFromState(suggestion.state, 'South India')
        : 'South India',
    category: suggestion.category,
    type: inferDestinationTypeFromCategory(suggestion.category),
    shortDescription,
    description: fullDescParts.join('\n\n') || shortDescription,
    latitude: Number(suggestion.latitude),
    longitude: Number(suggestion.longitude),
    popularityScore: 70,
    isFeatured: false,
    isTrending: false,
    isHiddenGem: suggestion.category === 'hidden-gems',
    status: options?.status ?? 'published',
    imageUrl: safeImage,
    galleryUrls: safeImage ? [safeImage] : [],
    attractions: (suggestion.suggestedAttractions ?? [])
      .map((a) => a.name.trim())
      .filter(Boolean)
      .slice(0, 10),
    nearbyIds: [],
    travelTips: ['Confirm current visiting hours, access rules, and local conditions before travelling.'],
    tags: [suggestion.category, suggestion.state.toLowerCase(), suggestion.city.toLowerCase()].filter(Boolean),
    visitingInfo: {
      bestSeason: 'October–March',
      idealDuration: '1 day',
      openingNote: 'Confirm current timings locally before visiting.',
      entryFeeNote: 'Confirm current entry fee or ticket policy locally.',
      officialSourceLabel: `Community verified (${suggestion.suggestionId})`,
      ...(isSafeExternalHttpsUrl(suggestion.mapLink) && suggestion.mapLink.trim()
        ? { officialSourceUrl: suggestion.mapLink.trim() }
        : {}),
    },
    verificationStatus: 'verified-overview',
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: adminUid,
    updatedBy: adminUid,
  };
}

/**
 * Converts visitor-suggested key attractions into linked Attraction records
 * pointing to the newly approved main destination.
 */
export function buildAttractionsFromSuggestion(
  suggestion: PlaceSuggestion,
  parentDestinationId: string,
  adminUid: string,
  options?: { status?: 'published' | 'draft'; nowIso?: string },
): Attraction[] {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const status = options?.status ?? 'published';
  const items: SuggestedAttraction[] = suggestion.suggestedAttractions ?? [];

  return items
    .filter((item) => item.name.trim().length >= 2)
    .slice(0, 10)
    .map((item, idx) => {
      const slug = slugifyPlaceName(item.name).slice(0, 48);
      const id = `${parentDestinationId.slice(0, 40)}-${slug}-${idx + 1}`.slice(0, 120);
      const safeImage =
        item.imageUrl && isSafeExternalHttpsUrl(item.imageUrl) ? item.imageUrl.trim() : undefined;
      const lat = Number.isFinite(item.latitude) ? item.latitude : suggestion.latitude;
      const lng = Number.isFinite(item.longitude) ? item.longitude : suggestion.longitude;
      const shortDesc =
        item.shortDescription.trim() ||
        `${item.name.trim()} — key attraction near ${suggestion.placeName.trim()}.`;

      return {
        id,
        parentDestinationId,
        name: item.name.trim(),
        category: item.category || suggestion.category,
        shortDescription: shortDesc,
        description: shortDesc,
        country: suggestion.country.trim() || 'India',
        state: suggestion.state.trim(),
        district: suggestion.district.trim(),
        city: suggestion.city.trim(),
        locationName:
          item.locationName.trim() || `${item.name.trim()}, ${suggestion.city.trim()}`,
        latitude: Number(lat),
        longitude: Number(lng),
        imageUrl: safeImage,
        galleryUrls: safeImage ? [safeImage] : [],
        ...(item.bestVisitingTime.trim()
          ? { bestVisitingTime: item.bestVisitingTime.trim() }
          : {}),
        displayOrder: idx,
        status,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: adminUid,
        updatedBy: adminUid,
      };
    });
}

/**
 * Extracts latitude/longitude from common Google Maps URLs pasted by visitors
 * (e.g. /@16.2564,80.2647, ?q=16.2564,80.2647, or !3d16.2564!4d80.2647).
 */
export function parseCoordsFromGoogleMapsUrl(
  rawUrl: string | undefined | null,
): { latitude: number; longitude: number } | null {
  const url = (rawUrl ?? '').trim();
  if (!url) return null;

  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  ];

  for (const re of patterns) {
    const match = url.match(re);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return { latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) };
    }
  }
  return null;
}

/**
 * Extracts a human-readable place name from common Google Maps URLs
 * (e.g. /maps/place/Gandikota+Fort/@14.8154,78.2856 or ?q=Charminar,+Hyderabad).
 */
export function extractPlaceNameFromGoogleMapsUrl(rawUrl: string | undefined | null): string {
  const url = (rawUrl ?? '').trim();
  if (!url) return '';

  const placeMatch = url.match(/\/maps\/place\/([^/@?#]+)/i);
  if (placeMatch?.[1]) {
    try {
      const decoded = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
      const cleaned = decoded.split(',')[0]?.trim() ?? '';
      if (cleaned.length >= 2 && !/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(decoded)) {
        return cleaned.slice(0, 120);
      }
    } catch {
      // Ignore malformed encoding
    }
  }

  try {
    const parsed = new URL(url);
    const q = parsed.searchParams.get('q') || parsed.searchParams.get('query') || '';
    const trimmed = q.trim();
    if (trimmed && !/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(trimmed)) {
      return (trimmed.split(',')[0] ?? trimmed).trim().slice(0, 120);
    }
  } catch {
    // Not a full URL
  }

  return '';
}

/**
 * Infers a best-fit destination category from a place name / short description.
 */
export function inferCategoryFromPlaceText(
  name: string,
  description = '',
): DestinationCategoryId | null {
  const text = `${name} ${description}`.toLowerCase();
  if (/\b(temple|mandir|masjid|mosque|church|dargah|gurudwara|monastery|shrine|ashram|jyotirlinga|peetham|mutt|basilica|cathedral|stupa)\b/.test(text)) {
    return 'temples-spiritual';
  }
  if (/\b(waterfall|waterfalls|falls|cascade|dudhsagar)\b/.test(text)) {
    return 'waterfalls';
  }
  if (/\b(beach|island|islands|cov[ea]|coast|bay|lagoon|harbour|harbor)\b/.test(text)) {
    return 'beaches-islands';
  }
  if (/\b(fort|palace|mahal|haveli|qila|citadel|buruju|castle|ruins)\b/.test(text)) {
    return 'forts-palaces';
  }
  if (/\b(national park|wildlife|sanctuary|tiger reserve|bird sanctuary|safari|forest|biosphere)\b/.test(text)) {
    return 'wildlife';
  }
  if (/\b(lake|reservoir|dam|river|backwater|backwaters|ghat)\b/.test(text)) {
    return 'lakes-rivers';
  }
  if (/\b(hill station|viewpoint|view point|peak|ridge|plateau|cliff)\b/.test(text)) {
    return 'hill-stations';
  }
  if (/\b(mountain|valley|pass|glacier|canyon|gorge|trek)\b/.test(text)) {
    return 'mountains-valleys';
  }
  if (/\b(museum|gallery|planetarium|memorial|science centre|science center)\b/.test(text)) {
    return 'museums';
  }
  if (/\b(monument|tomb|gate|tower|minar|stepwell|cave|caves|archaeological|heritage)\b/.test(text)) {
    return 'historical-monuments';
  }
  if (/\b(bazaar|market|street food|food street|chaat)\b/.test(text)) {
    return 'food-streets';
  }
  if (/\b(amusement|theme park|water park|film city|zoo)\b/.test(text)) {
    return 'amusement-parks';
  }
  return null;
}

export interface WhatsAppAlertPayload {
  suggestionId: string;
  placeName: string;
  category: string;
  city: string;
  state: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  description?: string;
  attractionNames?: string[];
  mapLink?: string;
}

/**
 * Formats a concise, plain-text WhatsApp notification for a new community place submission.
 */
export function formatWhatsAppSuggestionMessage(payload: WhatsAppAlertPayload): string {
  const locationParts = [payload.city, payload.state, payload.country]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ');
  const hasCoords =
    typeof payload.latitude === 'number' &&
    typeof payload.longitude === 'number' &&
    Number.isFinite(payload.latitude) &&
    Number.isFinite(payload.longitude);
  const mapsUrl =
    payload.mapLink && isSafeExternalHttpsUrl(payload.mapLink)
      ? payload.mapLink.trim()
      : hasCoords
        ? `https://www.google.com/maps/search/?api=1&query=${payload.latitude},${payload.longitude}`
        : '';

  const lines = [
    'New Place Added on TravelMate AI',
    `Place: ${payload.placeName.trim()}`,
    `Category: ${payload.category.trim()}`,
    locationParts ? `Location: ${locationParts}` : '',
    payload.attractionNames && payload.attractionNames.length > 0
      ? `Key Attractions (${payload.attractionNames.length}): ${payload.attractionNames.slice(0, 8).join(', ')}`
      : '',
    payload.description?.trim()
      ? `Note: ${payload.description.trim().slice(0, 220)}`
      : '',
    mapsUrl ? `Map: ${mapsUrl}` : '',
    `Ref: ${payload.suggestionId}`,
  ].filter(Boolean);

  return lines.join('\n');
}

