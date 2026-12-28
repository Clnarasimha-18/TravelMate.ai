import test from 'node:test';
import assert from 'node:assert/strict';
import {
  moveStop,
  formatDistanceKm,
  formatDurationMillis,
  computeStraightLineLegs,
  findLongestDetourStop,
  findDestinationsAlongCorridor,
  optimizeIntermediateStops,
  encodeJourneyShare,
  decodeJourneyShare,
  estimateJourneyBudget,
} from './journeyLogic';
import type { JourneyStop, SavedJourney } from '../../types/domain';
import { ALL_SEED_DESTINATIONS } from '../destinations/repository';

const hyderabad: JourneyStop = {
  id: 's-hyd',
  name: 'Hyderabad',
  city: 'Hyderabad',
  state: 'Telangana',
  lat: 17.385,
  lng: 78.4867,
  isMandatory: true,
  isCustom: false,
};

const kurnool: JourneyStop = {
  id: 's-kur',
  name: 'Kurnool Fort',
  city: 'Kurnool',
  state: 'Andhra Pradesh',
  lat: 15.8331,
  lng: 78.0537,
  isMandatory: false,
  isCustom: false,
};

const kolkata: JourneyStop = {
  id: 's-kol',
  name: 'Kolkata Detour',
  city: 'Kolkata',
  state: 'West Bengal',
  lat: 22.5726,
  lng: 88.3639,
  isMandatory: false,
  isCustom: false,
};

const tirupati: JourneyStop = {
  id: 's-tpt',
  name: 'Tirupati',
  city: 'Tirupati',
  state: 'Andhra Pradesh',
  lat: 13.6288,
  lng: 79.4192,
  isMandatory: true,
  isCustom: false,
};

test('covers all 28 Indian states and 8 Union Territories (36 total) with 200+ destinations', () => {
  assert.ok(ALL_SEED_DESTINATIONS.length >= 200, `Expected >= 200, got ${ALL_SEED_DESTINATIONS.length}`);
  const states = new Set(ALL_SEED_DESTINATIONS.map((d) => d.state));
  assert.equal(states.size, 36, `Expected 36 states+UTs, got ${states.size}`);
});

test('reorders intermediate stops cleanly without mutating original array', () => {
  const original = [kurnool, kolkata];
  const moved = moveStop(original, 1, -1);
  assert.equal(moved[0].id, 's-kol');
  assert.equal(moved[1].id, 's-kur');
  assert.equal(original[0].id, 's-kur');
});

test('formats distances and durations accurately', () => {
  assert.equal(formatDistanceKm(850), '850 m');
  assert.equal(formatDistanceKm(14320), '14.3 km');
  assert.equal(formatDistanceKm(432500), '433 km');
  assert.equal(formatDurationMillis(45 * 60000), '45 min');
  assert.equal(formatDurationMillis(120 * 60000), '2 hr');
  assert.equal(formatDurationMillis(155 * 60000), '2 hr 35 min');
});

test('computes straight-line legs honestly without inventing ETA duration', () => {
  const { legs, totalDistanceKm } = computeStraightLineLegs([hyderabad, kurnool, tirupati]);
  assert.equal(legs.length, 2);
  assert.equal(legs[0].source, 'straight-line-estimate');
  assert.equal(legs[0].durationMillis, 0);
  assert.ok(totalDistanceKm > 400 && totalDistanceKm < 600);
});

test('identifies the optional stop causing the largest detour', () => {
  const detour = findLongestDetourStop(hyderabad, tirupati, [kurnool, kolkata]);
  assert.ok(detour);
  assert.equal(detour.stop.id, 's-kol');
  assert.ok(detour.detourKm > 1000);
});

test('finds corridor destinations along Hyderabad to Tirupati route', () => {
  const hits = findDestinationsAlongCorridor(ALL_SEED_DESTINATIONS, hyderabad, tirupati, 140, 25);
  assert.ok(hits.length >= 3);
  const names = hits.map((h) => h.name.toLowerCase()).join(' ');
  assert.ok(names.includes('kurnool') || names.includes('ahobilam') || names.includes('gandikota'));
});

test('encodes and decodes shareable journey URLs faithfully', () => {
  const journey: SavedJourney = {
    id: 'j-1',
    title: 'Hyderabad to Tirupati Heritage Drive',
    startLocation: hyderabad,
    endLocation: tirupati,
    intermediateStops: [kurnool],
    startDate: '2027-01-10',
    daysCount: 4,
    travellers: 3,
    travelMode: 'CAR',
    totalBudgetInr: 25000,
    interests: ['Temples', 'History'],
    status: 'Planned',
    notes: 'Family trip',
    createdAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
  const encoded = encodeJourneyShare(journey);
  const decoded = decodeJourneyShare(encoded);
  assert.ok(decoded);
  assert.equal(decoded.title, journey.title);
  assert.equal(decoded.stops.length, 1);
  assert.equal(decoded.stops[0].name, 'Kurnool Fort');
  assert.equal(decoded.mode, 'CAR');
});

test('optimizeIntermediateStops shortens scrambled Hyderabad to Tirupati stop order', () => {
  const gandikota: JourneyStop = {
    id: 's-gand',
    name: 'Gandikota',
    city: 'Kadapa',
    state: 'Andhra Pradesh',
    lat: 14.8152,
    lng: 78.2886,
    isMandatory: false,
    isCustom: false,
  };
  const scrambled = [gandikota, kurnool];
  const result = optimizeIntermediateStops(hyderabad, tirupati, scrambled);
  assert.equal(result.stops[0].id, 's-kur');
  assert.equal(result.stops[1].id, 's-gand');
  assert.ok(result.savedKm > 50, `Expected significant savings, got ${result.savedKm}`);
  assert.ok(result.afterKm < result.beforeKm);
  // Original array should remain untouched
  assert.equal(scrambled[0].id, 's-gand');
});

test('estimateJourneyBudget computes realistic INR estimates across modes and tiers', () => {
  const soloTrainBudget = estimateJourneyBudget({
    distanceKm: 560,
    travelMode: 'TRAIN',
    daysCount: 2,
    travellers: 1,
    tier: 'budget',
  });
  // Train sleeper (~₹340) + 1 night room (₹1,100) + 2 days food (₹900) + local (₹400) ≈ ₹2,740
  assert.ok(soloTrainBudget.totalInr > 2000 && soloTrainBudget.totalInr < 4000, `Unexpected solo train total: ${soloTrainBudget.totalInr}`);
  assert.equal(soloTrainBudget.nights, 1);
  assert.equal(soloTrainBudget.rooms, 1);

  const familyCarBudget = estimateJourneyBudget({
    distanceKm: 560,
    travelMode: 'CAR',
    daysCount: 4,
    travellers: 4,
    tier: 'budget',
  });
  assert.equal(familyCarBudget.vehicles, 1);
  assert.equal(familyCarBudget.rooms, 2);
  assert.equal(familyCarBudget.nights, 3);
  assert.ok(familyCarBudget.totalInr > 18000 && familyCarBudget.totalInr < 28000, `Unexpected family car total: ${familyCarBudget.totalInr}`);

  const roundTripCar = estimateJourneyBudget({
    distanceKm: 560,
    travelMode: 'CAR',
    daysCount: 4,
    travellers: 4,
    tier: 'budget',
    roundTrip: true,
  });
  assert.ok(roundTripCar.transportInr > familyCarBudget.transportInr);

  const sameDayWalking = estimateJourneyBudget({
    distanceKm: 10,
    travelMode: 'WALKING',
    daysCount: 1,
    travellers: 1,
    tier: 'budget',
  });
  assert.equal(sameDayWalking.transportInr, 0);
  assert.equal(sameDayWalking.stayInr, 0);
});
