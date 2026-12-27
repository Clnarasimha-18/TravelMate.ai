import type {
  Attraction,
  BackupStatus,
  Destination,
  ImageBackupRecord,
  LocalizedPlaceText,
} from '../../types/domain';

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

export interface ParsedAddressParts {
  city: string;
  district: string;
  state: string;
  country: string;
}

export interface BackupSummaryCounts {
  total: number;
  backedUp: number;
  pending: number;
  external: number;
  missing: number;
  broken: number;
}

export type DeleteLinkedMode = 'cascade' | 'detach' | 'cancel';

export interface DeleteDestinationPlan {
  mode: DeleteLinkedMode;
  destinationId: string;
  toDeleteIds: string[];
  toDetachIds: string[];
}

/**
 * Great-circle straight-line distance in kilometers between two WGS84 points.
 * Always display this clearly as a straight-line distance, never as road distance.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c * 10) / 10;
}

export function validateGlobalCoordinates(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function sortAttractionsByOrder(items: Attraction[]): Attraction[] {
  return [...items].sort((a, b) => {
    const orderDiff = (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name);
  });
}

export function filterVisibleAttractions(
  items: Attraction[],
  parentDestinationId: string,
  includeDrafts: boolean,
): Attraction[] {
  return sortAttractionsByOrder(
    items.filter(
      (item) =>
        item.parentDestinationId === parentDestinationId &&
        (includeDrafts || item.status === 'published'),
    ),
  );
}

export function reorderAttractions(
  items: Attraction[],
  attractionId: string,
  direction: 'up' | 'down',
): Attraction[] {
  const sorted = sortAttractionsByOrder(items);
  const idx = sorted.findIndex((a) => a.id === attractionId);
  if (idx === -1) return sorted;

  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= sorted.length) return sorted;

  const next = [...sorted];
  const moved = next[idx];
  next[idx] = next[targetIdx];
  next[targetIdx] = moved;

  return next.map((item, position) => ({
    ...item,
    displayOrder: position,
  }));
}

export function resolveLocalizedField<K extends keyof LocalizedPlaceText>(
  translations: Record<string, LocalizedPlaceText> | undefined,
  languageCode: string,
  field: K,
  fallback: string,
): string {
  const exact = translations?.[languageCode]?.[field];
  if (typeof exact === 'string' && exact.trim().length > 0) {
    return exact.trim();
  }
  const baseLang = languageCode.split('-')[0];
  const baseVal = baseLang && baseLang !== languageCode ? translations?.[baseLang]?.[field] : undefined;
  if (typeof baseVal === 'string' && baseVal.trim().length > 0) {
    return baseVal.trim();
  }
  return fallback;
}

export function extractAddressPartsFromComponents(
  components: Array<{ longText?: string | null; types?: string[] }> | undefined,
  fallbackName = '',
): ParsedAddressParts {
  const list = components ?? [];
  const findFirst = (types: string[]): string => {
    for (const wanted of types) {
      const match = list.find((c) => Array.isArray(c.types) && c.types.includes(wanted));
      if (match?.longText?.trim()) return match.longText.trim();
    }
    return '';
  };

  const city =
    findFirst(['locality', 'postal_town', 'sublocality_level_1', 'sublocality', 'administrative_area_level_3']) ||
    fallbackName;
  const district = findFirst(['administrative_area_level_3', 'administrative_area_level_2']);
  const state = findFirst(['administrative_area_level_1']);
  const country = findFirst(['country']);

  return { city, district, state, country };
}

export function inferIndiaRegionFromState(
  state: string,
  fallback: Destination['region'] = 'South India',
): Destination['region'] {
  const s = state.trim().toLowerCase();
  if (!s) return fallback;
  if (['andhra pradesh', 'telangana', 'tamil nadu', 'kerala', 'karnataka', 'puducherry', 'lakshadweep', 'andaman and nicobar islands'].some((x) => s.includes(x))) {
    return 'South India';
  }
  if (['delhi', 'haryana', 'punjab', 'himachal pradesh', 'uttarakhand', 'uttar pradesh', 'jammu', 'kashmir', 'ladakh', 'chandigarh', 'rajasthan'].some((x) => s.includes(x))) {
    return 'North India';
  }
  if (['maharashtra', 'gujarat', 'goa', 'dadra', 'daman', 'diu'].some((x) => s.includes(x))) {
    return 'West India';
  }
  if (['west bengal', 'odisha', 'bihar', 'jharkhand'].some((x) => s.includes(x))) {
    return 'East India';
  }
  if (['madhya pradesh', 'chhattisgarh'].some((x) => s.includes(x))) {
    return 'Central India';
  }
  if (['assam', 'arunachal', 'manipur', 'meghalaya', 'mizoram', 'nagaland', 'sikkim', 'tripura'].some((x) => s.includes(x))) {
    return 'Northeast India';
  }
  return fallback;
}

export function planDestinationDelete(
  attractions: Attraction[],
  destinationId: string,
  mode: DeleteLinkedMode,
): DeleteDestinationPlan {
  const linked = attractions.filter((a) => a.parentDestinationId === destinationId);
  if (mode === 'cascade') {
    return {
      mode,
      destinationId,
      toDeleteIds: linked.map((a) => a.id),
      toDetachIds: [],
    };
  }
  if (mode === 'detach') {
    return {
      mode,
      destinationId,
      toDeleteIds: [],
      toDetachIds: linked.map((a) => a.id),
    };
  }
  return {
    mode,
    destinationId,
    toDeleteIds: [],
    toDetachIds: [],
  };
}

export function inferBackupStatusFromUrl(url: string | undefined): BackupStatus {
  const clean = (url ?? '').trim();
  if (!clean) return 'missing';
  if (clean.startsWith('/')) return 'backed_up';
  if (clean.startsWith('https://')) return 'external';
  return 'broken';
}

export function computeImageBackupSummary(
  destinations: Destination[],
  attractions: Attraction[],
  backups: ImageBackupRecord[],
): BackupSummaryCounts {
  const backupByKey = new Map<string, ImageBackupRecord>();
  for (const record of backups) {
    backupByKey.set(`${record.entityType}:${record.entityId}`, record);
  }

  const summary: BackupSummaryCounts = {
    total: 0,
    backedUp: 0,
    pending: 0,
    external: 0,
    missing: 0,
    broken: 0,
  };

  const tally = (status: BackupStatus) => {
    summary.total += 1;
    if (status === 'backed_up') summary.backedUp += 1;
    else if (status === 'pending') summary.pending += 1;
    else if (status === 'external') summary.external += 1;
    else if (status === 'missing') summary.missing += 1;
    else summary.broken += 1;
  };

  for (const d of destinations) {
    const rec = backupByKey.get(`destination:${d.id}`);
    tally(rec?.backupStatus ?? d.imageMeta?.backupStatus ?? inferBackupStatusFromUrl(d.imageUrl));
  }
  for (const a of attractions) {
    const rec = backupByKey.get(`attraction:${a.id}`);
    tally(rec?.backupStatus ?? a.imageMeta?.backupStatus ?? inferBackupStatusFromUrl(a.imageUrl));
  }

  return summary;
}

export function isSafeImageAssetUrl(url: string | undefined): boolean {
  const clean = (url ?? '').trim();
  if (!clean) return false;
  if (clean.startsWith('/')) return true;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function slugifySafeId(raw: string, prefix = 'item'): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);
  return cleaned || `${prefix}-${Date.now()}`;
}

export type AttractionTransportMode = 'DRIVING' | 'WALKING' | 'TRANSIT';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface HubSpokeConnection {
  id: string;
  attractionId: string;
  attractionIndex: number;
  origin: LatLngPoint;
  destination: LatLngPoint;
  straightLineKm: number;
  color: string;
}

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface ProjectedMapPoint {
  x: number;
  y: number;
}

export type AttractionRouteStatus =
  | 'idle'
  | 'loading'
  | 'live-road'
  | 'unavailable'
  | 'quota-exceeded';

export interface AttractionRouteData {
  attractionId: string;
  transportMode: AttractionTransportMode;
  status: AttractionRouteStatus;
  distanceMeters: number | null;
  durationMillis: number | null;
  straightLineKm: number;
  source: 'google-routes' | 'none';
  errorMessage?: string;
}

const SPOKE_PALETTE = [
  '#0f766e', // deep teal
  '#b45309', // warm amber
  '#1d4ed8', // royal blue
  '#7c3aed', // violet
  '#be123c', // crimson
  '#047857', // emerald
  '#0369a1', // ocean
  '#a16207', // ochre
  '#4338ca', // indigo
  '#0e7490', // cyan-slate
];

export function getRouteSpokeColor(
  index: number,
  isSelected: boolean,
  hasAnySelection: boolean,
): { color: string; opacity: number; weight: number; zIndex: number } {
  const baseColor = SPOKE_PALETTE[((index % SPOKE_PALETTE.length) + SPOKE_PALETTE.length) % SPOKE_PALETTE.length];
  if (isSelected) {
    return {
      color: '#e11d48',
      opacity: 1,
      weight: 6,
      zIndex: 25,
    };
  }
  if (hasAnySelection) {
    return {
      color: baseColor,
      opacity: 0.28,
      weight: 3,
      zIndex: 2,
    };
  }
  return {
    color: baseColor,
    opacity: 0.85,
    weight: 4,
    zIndex: 8,
  };
}

/**
 * Always builds independent hub-and-spoke connections: Main Destination -> Each Attraction.
 * Never chains Attraction i -> Attraction i+1.
 */
export function buildHubSpokeConnections(
  mainDestination: Pick<Destination, 'id' | 'latitude' | 'longitude'>,
  attractions: Attraction[],
): HubSpokeConnection[] {
  if (!validateGlobalCoordinates(mainDestination.latitude, mainDestination.longitude)) {
    return [];
  }

  const origin: LatLngPoint = {
    lat: mainDestination.latitude,
    lng: mainDestination.longitude,
  };

  const connections: HubSpokeConnection[] = [];
  attractions.forEach((attr, index) => {
    if (!validateGlobalCoordinates(attr.latitude, attr.longitude)) {
      return;
    }
    const straightLineKm = haversineDistanceKm(
      origin.lat,
      origin.lng,
      attr.latitude,
      attr.longitude,
    );
    connections.push({
      id: `${mainDestination.id}->${attr.id}`,
      attractionId: attr.id,
      attractionIndex: index,
      origin: { lat: origin.lat, lng: origin.lng },
      destination: { lat: attr.latitude, lng: attr.longitude },
      straightLineKm,
      color: SPOKE_PALETTE[index % SPOKE_PALETTE.length],
    });
  });

  return connections;
}

/**
 * Computes a padded geographic bounding box covering the main destination and all valid points.
 */
export function computeBoundsForLocations(
  mainPoint: LatLngPoint,
  additionalPoints: LatLngPoint[],
  paddingRatio = 0.14,
): GeoBounds {
  const validPoints = [mainPoint, ...additionalPoints].filter((p) =>
    validateGlobalCoordinates(p.lat, p.lng),
  );

  if (validPoints.length === 0) {
    return { north: 1, south: -1, east: 1, west: -1 };
  }

  let minLat = validPoints[0].lat;
  let maxLat = validPoints[0].lat;
  let minLng = validPoints[0].lng;
  let maxLng = validPoints[0].lng;

  for (const p of validPoints) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const rawLatSpan = maxLat - minLat;
  const rawLngSpan = maxLng - minLng;
  const minSpan = 0.01;
  const latPad = Math.max(rawLatSpan * paddingRatio, minSpan * 0.5);
  const lngPad = Math.max(rawLngSpan * paddingRatio, minSpan * 0.5);

  return {
    north: Math.min(90, maxLat + latPad),
    south: Math.max(-90, minLat - latPad),
    east: Math.min(180, maxLng + lngPad),
    west: Math.max(-180, minLng - lngPad),
  };
}

/**
 * Projects arbitrary global lat/lng coordinates into an SVG viewport while preserving aspect ratio
 * using a cosine-corrected local equirectangular projection so hub-and-spoke layouts look accurate
 * for Tirupati, Hyderabad, Paris, Tokyo, or any destination worldwide.
 */
export function projectPointsToViewport(
  points: LatLngPoint[],
  width: number,
  height: number,
  padding = 56,
): (point: LatLngPoint) => ProjectedMapPoint {
  const valid = points.filter((p) => validateGlobalCoordinates(p.lat, p.lng));
  const usableW = Math.max(1, width - padding * 2);
  const usableH = Math.max(1, height - padding * 2);

  if (valid.length === 0) {
    return () => ({ x: width / 2, y: height / 2 });
  }

  const avgLat = valid.reduce((sum, p) => sum + p.lat, 0) / valid.length;
  const cosLat = Math.max(0.2, Math.cos((avgLat * Math.PI) / 180));

  const rawXs = valid.map((p) => p.lng * cosLat);
  const rawYs = valid.map((p) => -p.lat);

  const minX = Math.min(...rawXs);
  const maxX = Math.max(...rawXs);
  const minY = Math.min(...rawYs);
  const maxY = Math.max(...rawYs);

  const spanX = maxX - minX;
  const spanY = maxY - minY;

  if (spanX < 1e-6 && spanY < 1e-6) {
    return () => ({ x: width / 2, y: height / 2 });
  }

  const scale = Math.min(
    spanX > 1e-6 ? usableW / spanX : Number.POSITIVE_INFINITY,
    spanY > 1e-6 ? usableH / spanY : Number.POSITIVE_INFINITY,
  );
  const safeScale = Number.isFinite(scale) ? scale : 1;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  return (point: LatLngPoint): ProjectedMapPoint => {
    const rx = point.lng * cosLat;
    const ry = -point.lat;
    return {
      x: Math.round((width / 2 + (rx - centerX) * safeScale) * 10) / 10,
      y: Math.round((height / 2 + (ry - centerY) * safeScale) * 10) / 10,
    };
  };
}

export function formatRouteDuration(durationMillis: number | null | undefined): string {
  if (durationMillis == null || !Number.isFinite(durationMillis) || durationMillis <= 0) {
    return '';
  }
  const totalMinutes = Math.max(1, Math.round(durationMillis / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
}

export function getGoogleMapsDirectionsUrl(
  origin: LatLngPoint,
  destination: LatLngPoint,
  mode: AttractionTransportMode = 'DRIVING',
): string {
  const modeMap: Record<AttractionTransportMode, string> = {
    DRIVING: 'driving',
    WALKING: 'walking',
    TRANSIT: 'transit',
  };
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
    `${origin.lat},${origin.lng}`,
  )}&destination=${encodeURIComponent(
    `${destination.lat},${destination.lng}`,
  )}&travelmode=${modeMap[mode]}`;
}

export function getTransportModeLabel(mode: AttractionTransportMode): string {
  switch (mode) {
    case 'WALKING':
      return 'Walking';
    case 'TRANSIT':
      return 'Transit';
    case 'DRIVING':
    default:
      return 'Driving';
  }
}

export function isQuotaOrAuthError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('Quota') ||
    msg.includes('OverQuotaMapError')
  );
}

export const OSM_GEOCODED_PLACE_ID = 'osm-geocoded';
export const APPROX_NEAR_MAIN_PLACE_ID = 'approx-near-main';

export interface GeocodedAttractionCoord {
  lat: number;
  lng: number;
  displayName?: string;
}

export function isDerivedAttraction(attraction: Pick<Attraction, 'placeId'>): boolean {
  return (
    attraction.placeId === OSM_GEOCODED_PLACE_ID ||
    attraction.placeId === APPROX_NEAR_MAIN_PLACE_ID
  );
}

export function isApproximateAttraction(attraction: Pick<Attraction, 'placeId'>): boolean {
  return attraction.placeId === APPROX_NEAR_MAIN_PLACE_ID;
}

/**
 * Normalizes a key-attraction label into a concise place query for free geocoding.
 * Strips descriptive suffixes like "nearby", "across the Yamuna", "region", or "trail".
 */
export function cleanAttractionSearchQuery(rawName: string): string {
  return rawName
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+(?:nearby|region|trail|viewpoint area|corridor)$/i, '')
    .replace(/\s+across\s+the\s+.+$/i, '')
    .replace(/\s+and\s+local\s+sights$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAttractionKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Deterministic radial offset around the main destination pin so key attractions
 * without verified geocoded coordinates remain visibly separated and connected
 * via independent hub-and-spoke lines instead of stacking on top of the main pin.
 */
function offsetCoordinateKm(
  lat: number,
  lng: number,
  distanceKm: number,
  bearingRad: number,
): LatLngPoint {
  const earthKmPerDegLat = 111.32;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLat = (distanceKm * Math.cos(bearingRad)) / earthKmPerDegLat;
  const dLng = (distanceKm * Math.sin(bearingRad)) / (earthKmPerDegLat * cosLat);
  return {
    lat: Number((lat + dLat).toFixed(6)),
    lng: Number((lng + dLng).toFixed(6)),
  };
}

/**
 * Combines admin-published attractions with every key attraction listed on a destination
 * so ALL destinations immediately connect every key attraction to the main location pin.
 * Priority:
 *  1. Admin-published Supabase attractions (exact curated data & coords)
 *  2. Free OpenStreetMap geocoded coordinates (within 45 km of the main location)
 *  3. Deterministic radial placement right around the main location (flagged as approximate)
 */
export function buildCombinedDestinationAttractions(
  destination: Pick<
    Destination,
    'id' | 'name' | 'category' | 'country' | 'state' | 'district' | 'city' | 'latitude' | 'longitude' | 'attractions'
  >,
  publishedAttractions: Attraction[],
  geocodedByName: Record<string, GeocodedAttractionCoord | null | undefined> = {},
): Attraction[] {
  const result: Attraction[] = [...sortAttractionsByOrder(publishedAttractions)];
  const existingKeys = new Set(result.map((a) => normalizeAttractionKey(a.name)));

  const extraNames = (Array.isArray(destination.attractions) ? destination.attractions : [])
    .filter((n): n is string => typeof n === 'string')
    .map((n) => n.trim())
    .filter((n) => n.length > 0 && !existingKeys.has(normalizeAttractionKey(n)));

  if (extraNames.length === 0) {
    return result;
  }

  const totalExtra = extraNames.length;
  const baseOrder = result.length;

  extraNames.forEach((label, idx) => {
    const key = normalizeAttractionKey(label);
    existingKeys.add(key);

    const geocoded = geocodedByName[label] ?? geocodedByName[cleanAttractionSearchQuery(label)];
    const hasValidGeo =
      geocoded != null &&
      validateGlobalCoordinates(geocoded.lat, geocoded.lng) &&
      haversineDistanceKm(destination.latitude, destination.longitude, geocoded.lat, geocoded.lng) <= 45;

    let coords: LatLngPoint;
    let placeId: string;
    let locationName: string;
    let shortDescription: string;

    if (hasValidGeo && geocoded) {
      // Avoid exact pin overlap with the main destination star marker
      const distFromMain = haversineDistanceKm(
        destination.latitude,
        destination.longitude,
        geocoded.lat,
        geocoded.lng,
      );
      if (distFromMain < 0.08) {
        const angle = (idx / Math.max(1, totalExtra)) * Math.PI * 2 + Math.PI / 6;
        coords = offsetCoordinateKm(destination.latitude, destination.longitude, 0.35, angle);
        placeId = APPROX_NEAR_MAIN_PLACE_ID;
        locationName = `Within ${destination.name} complex, ${destination.city}`;
        shortDescription = `Part of the ${destination.name} landmark area in ${destination.city}.`;
      } else {
        coords = { lat: geocoded.lat, lng: geocoded.lng };
        placeId = OSM_GEOCODED_PLACE_ID;
        locationName = geocoded.displayName || `${label}, ${destination.city}`;
        shortDescription = `Connected attraction located via OpenStreetMap near ${destination.name}.`;
      }
    } else {
      const angle = (idx / Math.max(1, totalExtra)) * Math.PI * 2 + Math.PI / 4;
      const radiusKm = 0.45 + (idx % 2) * 0.28;
      coords = offsetCoordinateKm(destination.latitude, destination.longitude, radiusKm, angle);
      placeId = APPROX_NEAR_MAIN_PLACE_ID;
      locationName = `Near ${destination.name}, ${destination.city} (approx. area)`;
      shortDescription = `Key attraction connected to ${destination.name}. Approximate pin near the main landmark.`;
    }

    result.push({
      id: `key-${slugifySafeId(destination.id, 'dest')}-${slugifySafeId(label, `spot-${idx + 1}`)}`,
      parentDestinationId: destination.id,
      name: label,
      category: destination.category,
      shortDescription,
      description: shortDescription,
      country: destination.country || 'India',
      state: destination.state || '',
      district: destination.district,
      city: destination.city || destination.name,
      locationName,
      latitude: coords.lat,
      longitude: coords.lng,
      placeId,
      galleryUrls: [],
      displayOrder: baseOrder + idx,
      status: 'published',
    });
  });

  return result;
}

