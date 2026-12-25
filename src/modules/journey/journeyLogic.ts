import type {
  Destination,
  JourneyStop,
  JourneyTravelMode,
  RouteLegInfo,
  SavedJourney,
} from '../../types/domain';
import { haversineDistanceKm } from '../map/geo';

export const TRAVEL_MODE_LABELS: Record<JourneyTravelMode, string> = {
  CAR: 'Car',
  BIKE: 'Bike / Two-wheeler',
  BUS: 'Bus (Transit)',
  TRAIN: 'Train (Transit)',
  WALKING: 'Walking',
};

export type GoogleRouteTravelMode = 'DRIVING' | 'TWO_WHEELER' | 'TRANSIT' | 'WALKING';

export function toGoogleTravelMode(mode: JourneyTravelMode): GoogleRouteTravelMode {
  switch (mode) {
    case 'CAR':
      return 'DRIVING';
    case 'BIKE':
      return 'TWO_WHEELER';
    case 'BUS':
    case 'TRAIN':
      return 'TRANSIT';
    case 'WALKING':
      return 'WALKING';
  }
}

export function destinationToStop(dest: Destination, isMandatory = false): JourneyStop {
  return {
    id: `stop-${dest.id}`,
    destinationId: dest.id,
    name: dest.name,
    city: dest.city,
    state: dest.state,
    lat: dest.latitude,
    lng: dest.longitude,
    isMandatory,
    isCustom: false,
    category: dest.category,
  };
}

export function moveStop(stops: JourneyStop[], index: number, direction: -1 | 1): JourneyStop[] {
  const nextIndex = index + direction;
  if (index < 0 || index >= stops.length || nextIndex < 0 || nextIndex >= stops.length) {
    return stops;
  }
  const copy = [...stops];
  const [item] = copy.splice(index, 1);
  copy.splice(nextIndex, 0, item);
  return copy;
}

export function formatDistanceKm(meters: number): string {
  const km = meters / 1000;
  if (km < 1) return `${Math.round(meters)} m`;
  return `${km >= 100 ? Math.round(km) : km.toFixed(1)} km`;
}

export function formatDurationMillis(ms: number): string {
  const totalMinutes = Math.max(1, Math.round(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} hr`;
  return `${hours} hr ${mins} min`;
}

/** Computes honest straight-line Haversine leg estimates clearly flagged as non-routed fallback. */
export function computeStraightLineLegs(allStops: JourneyStop[]): {
  legs: RouteLegInfo[];
  totalDistanceKm: number;
} {
  const legs: RouteLegInfo[] = [];
  let totalKm = 0;
  for (let i = 0; i < allStops.length - 1; i++) {
    const a = allStops[i];
    const b = allStops[i + 1];
    const km = haversineDistanceKm(a.lat, a.lng, b.lat, b.lng);
    totalKm += km;
    legs.push({
      fromLabel: a.name,
      toLabel: b.name,
      distanceMeters: Math.round(km * 1000),
      durationMillis: 0, // Do NOT invent travel time without routing API
      source: 'straight-line-estimate',
    });
  }
  return { legs, totalDistanceKm: Math.round(totalKm * 10) / 10 };
}

/** Estimates extra straight-line detour cost of each optional intermediate stop. */
export function findLongestDetourStop(
  start: JourneyStop,
  end: JourneyStop,
  intermediates: JourneyStop[],
): { stop: JourneyStop; detourKm: number } | null {
  const candidates = intermediates.filter((s) => !s.isMandatory);
  if (candidates.length === 0) return null;

  const sequence = [start, ...intermediates, end];
  let worst: { stop: JourneyStop; detourKm: number } | null = null;

  for (const stop of candidates) {
    const idx = sequence.findIndex((s) => s.id === stop.id);
    if (idx <= 0 || idx >= sequence.length - 1) continue;
    const prev = sequence[idx - 1];
    const next = sequence[idx + 1];
    const direct = haversineDistanceKm(prev.lat, prev.lng, next.lat, next.lng);
    const via =
      haversineDistanceKm(prev.lat, prev.lng, stop.lat, stop.lng) +
      haversineDistanceKm(stop.lat, stop.lng, next.lat, next.lng);
    const detourKm = Math.max(0, Math.round((via - direct) * 10) / 10);
    if (!worst || detourKm > worst.detourKm) {
      worst = { stop, detourKm };
    }
  }
  return worst;
}

function sequenceDistanceKm(start: JourneyStop, end: JourneyStop, middle: JourneyStop[]): number {
  const seq = [start, ...middle, end];
  let sum = 0;
  for (let i = 0; i < seq.length - 1; i++) {
    sum += haversineDistanceKm(seq[i].lat, seq[i].lng, seq[i + 1].lat, seq[i + 1].lng);
  }
  return sum;
}

/**
 * Reorders intermediate stops (keeping start and end fixed) using nearest-neighbor
 * initialization followed by 2-opt refinement to minimize total straight-line distance.
 */
export function optimizeIntermediateStops(
  start: JourneyStop,
  end: JourneyStop,
  intermediates: JourneyStop[],
): { stops: JourneyStop[]; beforeKm: number; afterKm: number; savedKm: number } {
  const beforeRaw = sequenceDistanceKm(start, end, intermediates);
  if (intermediates.length < 2) {
    const rounded = Math.round(beforeRaw * 10) / 10;
    return { stops: intermediates, beforeKm: rounded, afterKm: rounded, savedKm: 0 };
  }

  // Greedy nearest-neighbor pass from start
  const remaining = [...intermediates];
  const ordered: JourneyStop[] = [];
  let cursor = start;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineDistanceKm(cursor.lat, cursor.lng, remaining[i].lat, remaining[i].lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [picked] = remaining.splice(bestIdx, 1);
    ordered.push(picked);
    cursor = picked;
  }

  // 2-opt segment reversal pass with fixed endpoints
  let improved = true;
  let guard = 0;
  while (improved && guard < 40) {
    improved = false;
    guard += 1;
    let currentBest = sequenceDistanceKm(start, end, ordered);
    for (let i = 0; i < ordered.length - 1; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        const candidate = [
          ...ordered.slice(0, i),
          ...ordered.slice(i, j + 1).reverse(),
          ...ordered.slice(j + 1),
        ];
        const candidateDist = sequenceDistanceKm(start, end, candidate);
        if (candidateDist + 0.05 < currentBest) {
          ordered.splice(0, ordered.length, ...candidate);
          currentBest = candidateDist;
          improved = true;
        }
      }
    }
  }

  const afterRaw = sequenceDistanceKm(start, end, ordered);
  if (afterRaw + 0.1 >= beforeRaw) {
    const rounded = Math.round(beforeRaw * 10) / 10;
    return { stops: intermediates, beforeKm: rounded, afterKm: rounded, savedKm: 0 };
  }

  const beforeKm = Math.round(beforeRaw * 10) / 10;
  const afterKm = Math.round(afterRaw * 10) / 10;
  return {
    stops: ordered,
    beforeKm,
    afterKm,
    savedKm: Math.max(0, Math.round((beforeKm - afterKm) * 10) / 10),
  };
}

/**
 * Finds catalog destinations located near the corridor between start and end.
 * Used to ground AI Route Assistant suggestions in real catalog records.
 */
export function findDestinationsAlongCorridor(
  catalog: Destination[],
  start: { lat: number; lng: number },
  end: { lat: number; lng: number },
  corridorPaddingKm = 130,
  limit = 28,
): Destination[] {
  const directKm = haversineDistanceKm(start.lat, start.lng, end.lat, end.lng);
  const scored = catalog
    .map((dest) => {
      const d1 = haversineDistanceKm(start.lat, start.lng, dest.latitude, dest.longitude);
      const d2 = haversineDistanceKm(dest.latitude, dest.longitude, end.lat, end.lng);
      const detourKm = Math.max(0, d1 + d2 - directKm);
      return { dest, d1, d2, detourKm };
    })
    .filter((entry) => entry.detourKm <= corridorPaddingKm && entry.d1 > 5 && entry.d2 > 5)
    .sort((a, b) => a.detourKm - b.detourKm || b.dest.popularityScore - a.dest.popularityScore)
    .slice(0, limit);

  return scored.map((s) => s.dest);
}

/** Compact, URL-safe share encoding for journeys (no sensitive credentials included). */
export interface SharedJourneyPayload {
  title: string;
  startId?: string;
  startName: string;
  startLat: number;
  startLng: number;
  endId?: string;
  endName: string;
  endLat: number;
  endLng: number;
  stops: Array<{ id?: string; name: string; city: string; state: string; lat: number; lng: number; m?: 1 }>;
  mode: JourneyTravelMode;
  days: number;
  travellers: number;
  budget: number;
}

export function encodeJourneyShare(journey: SavedJourney): string {
  const payload: SharedJourneyPayload = {
    title: journey.title,
    startId: journey.startLocation.destinationId,
    startName: journey.startLocation.name,
    startLat: Number(journey.startLocation.lat.toFixed(4)),
    startLng: Number(journey.startLocation.lng.toFixed(4)),
    endId: journey.endLocation.destinationId,
    endName: journey.endLocation.name,
    endLat: Number(journey.endLocation.lat.toFixed(4)),
    endLng: Number(journey.endLocation.lng.toFixed(4)),
    stops: journey.intermediateStops.map((s) => ({
      id: s.destinationId,
      name: s.name,
      city: s.city,
      state: s.state,
      lat: Number(s.lat.toFixed(4)),
      lng: Number(s.lng.toFixed(4)),
      ...(s.isMandatory ? { m: 1 as const } : {}),
    })),
    mode: journey.travelMode,
    days: journey.daysCount,
    travellers: journey.travellers,
    budget: journey.totalBudgetInr,
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeJourneyShare(encoded: string): SharedJourneyPayload | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as SharedJourneyPayload;
    if (!parsed || typeof parsed.startLat !== 'number' || typeof parsed.endLat !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildDefaultDayPlan(
  journeyStops: JourneyStop[],
  daysCount: number,
): Array<{ day: number; title: string; stops: string[]; notes: string }> {
  const safeDays = Math.max(1, Math.min(14, daysCount));
  if (journeyStops.length === 0) return [];
  const plans: Array<{ day: number; title: string; stops: string[]; notes: string }> = [];
  const perDay = Math.ceil(journeyStops.length / safeDays);
  for (let d = 0; d < safeDays; d++) {
    const slice = journeyStops.slice(d * perDay, (d + 1) * perDay);
    if (slice.length === 0) continue;
    const names = slice.map((s) => s.name);
    plans.push({
      day: d + 1,
      title: d === 0 ? `Departure & ${names[names.length - 1]}` : `Explore ${names.join(' → ')}`,
      stops: names,
      notes: 'Allow buffer time for rest stops and verify monument/temple hours officially before visiting.',
    });
  }
  return plans;
}
