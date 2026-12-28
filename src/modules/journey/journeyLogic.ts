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

export type TripBudgetTier = 'budget' | 'mid' | 'luxury';

export interface JourneyBudgetEstimateInput {
  distanceKm: number;
  travelMode: JourneyTravelMode;
  daysCount: number;
  travellers: number;
  tier: TripBudgetTier;
  roundTrip?: boolean;
  isStraightLine?: boolean;
}

export interface JourneyBudgetBreakdown {
  transportInr: number;
  stayInr: number;
  foodInr: number;
  localInr: number;
  totalInr: number;
  perPersonInr: number;
  perDayInr: number;
  nights: number;
  rooms: number;
  vehicles: number;
  distanceUsedKm: number;
  transportRateLabel: string;
}

const STAY_RATE_PER_ROOM_NIGHT: Record<TripBudgetTier, number> = {
  budget: 1100, // hostel / guesthouse / budget lodge (typical India 2025-2026)
  mid: 3000, // clean 3-star AC hotel / boutique homestay
  luxury: 10500, // heritage / 5-star hotel
};

const FOOD_RATE_PER_PERSON_DAY: Record<TripBudgetTier, number> = {
  budget: 450, // local thalis, dhabas, street food
  mid: 1100, // casual restaurants + breakfast & cafes
  luxury: 2800, // upscale / hotel dining
};

const LOCAL_BUFFER_PER_PERSON_DAY: Record<TripBudgetTier, number> = {
  budget: 200, // autos / metro / standard entry fees
  mid: 450, // app cabs / monuments / activities
  luxury: 1000, // private local transfers / guided visits
};

function roundToNearest10(amount: number): number {
  return Math.max(0, Math.round(amount / 10) * 10);
}

/**
 * Estimates realistic India trip cost in INR based on typical 2025-2026 market rates:
 * - Own car fuel + tolls: ~₹9/km per car (4 travellers/car; petrol ₹95-102/L)
 * - Bike fuel: ~₹3/km per bike (2 travellers/bike)
 * - Bus: ~₹1.8/km per person (ordinary ₹1-1.5/km, AC Volvo ₹2-3/km)
 * - Train: ~₹1.2/km per person (Sleeper ₹0.4-0.6/km, 3AC/2AC ₹1.2-2/km)
 * - Stay: Budget ₹1,100 | Mid ₹3,000 | Luxury ₹10,500 per room/night (2 per room)
 * - Food: Budget ₹450 | Mid ₹1,100 | Luxury ₹2,800 per person/day
 * - Local & entry buffer: Budget ₹200 | Mid ₹450 | Luxury ₹1,000 per person/day
 */
export function estimateJourneyBudget(input: JourneyBudgetEstimateInput): JourneyBudgetBreakdown {
  const safeDays = Math.max(1, Math.floor(input.daysCount || 1));
  const safeTravellers = Math.max(1, Math.floor(input.travellers || 1));
  const baseDistance = Number.isFinite(input.distanceKm) && input.distanceKm > 0 ? input.distanceKm : 0;
  // Straight-line distances slightly understate real highway distance; apply modest 1.18x factor
  const adjustedOneWay = input.isStraightLine ? baseDistance * 1.18 : baseDistance;
  const distanceUsedKm = Math.round(adjustedOneWay * (input.roundTrip ? 2 : 1));
  const nights = Math.max(0, safeDays - 1);
  const rooms = nights > 0 ? Math.ceil(safeTravellers / 2) : 0;

  let transportRaw = 0;
  let vehicles = 0;
  let transportRateLabel = '₹0/km';

  switch (input.travelMode) {
    case 'CAR': {
      vehicles = Math.ceil(safeTravellers / 4);
      const ratePerKm = input.tier === 'luxury' ? 14 : 9;
      transportRaw = distanceUsedKm * ratePerKm * vehicles;
      transportRateLabel = `₹${ratePerKm}/km × ${vehicles} ${vehicles === 1 ? 'car' : 'cars'}`;
      break;
    }
    case 'BIKE': {
      vehicles = Math.ceil(safeTravellers / 2);
      transportRaw = distanceUsedKm * 3 * vehicles;
      transportRateLabel = `₹3/km × ${vehicles} ${vehicles === 1 ? 'bike' : 'bikes'}`;
      break;
    }
    case 'BUS': {
      const rate = input.tier === 'budget' ? 1.4 : input.tier === 'mid' ? 2.2 : 3.0;
      transportRaw = distanceUsedKm * rate * safeTravellers;
      transportRateLabel = `₹${rate.toFixed(1)}/km × ${safeTravellers}`;
      break;
    }
    case 'TRAIN': {
      const rate = input.tier === 'budget' ? 0.6 : input.tier === 'mid' ? 1.4 : 2.6;
      transportRaw = distanceUsedKm * rate * safeTravellers;
      transportRateLabel = `₹${rate.toFixed(1)}/km × ${safeTravellers}`;
      break;
    }
    case 'WALKING':
    default:
      transportRaw = 0;
      transportRateLabel = '₹0/km (walking)';
      break;
  }

  const stayRaw = nights * rooms * STAY_RATE_PER_ROOM_NIGHT[input.tier];
  const foodRaw = safeDays * safeTravellers * FOOD_RATE_PER_PERSON_DAY[input.tier];
  const localRaw = safeDays * safeTravellers * LOCAL_BUFFER_PER_PERSON_DAY[input.tier];

  const transportInr = roundToNearest10(transportRaw);
  const stayInr = roundToNearest10(stayRaw);
  const foodInr = roundToNearest10(foodRaw);
  const localInr = roundToNearest10(localRaw);
  const totalInr = transportInr + stayInr + foodInr + localInr;

  return {
    transportInr,
    stayInr,
    foodInr,
    localInr,
    totalInr,
    perPersonInr: Math.round(totalInr / safeTravellers),
    perDayInr: Math.round(totalInr / safeDays),
    nights,
    rooms,
    vehicles,
    distanceUsedKm,
    transportRateLabel,
  };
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
