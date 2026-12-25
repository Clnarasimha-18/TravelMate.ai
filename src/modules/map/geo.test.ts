import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRouteDistanceKm,
  findNearestDestinations,
  haversineDistanceKm,
  projectIndiaCoords,
} from './geo';
import { SEED_DESTINATIONS } from '../destinations/seedData';

test('computes plausible Haversine distance between Hyderabad and Tirupati', () => {
  const d = haversineDistanceKm(17.3616, 78.4747, 13.6833, 79.3474);
  assert.ok(d > 400 && d < 450, `Expected ~420 km, got ${d}`);
});

test('sums multi-stop route distances', () => {
  const charminar = SEED_DESTINATIONS.find((d) => d.id === 'charminar')!;
  const golconda = SEED_DESTINATIONS.find((d) => d.id === 'golconda-fort')!;
  const tirumala = SEED_DESTINATIONS.find((d) => d.id === 'tirumala-temple')!;
  const total = computeRouteDistanceKm([charminar, golconda, tirumala]);
  assert.ok(total > 400);
});

test('finds nearest destinations excluding self', () => {
  const baga = SEED_DESTINATIONS.find((d) => d.id === 'baga-beach')!;
  const nearest = findNearestDestinations(baga, SEED_DESTINATIONS, 3);
  assert.equal(nearest.length, 3);
  assert.ok(nearest.every((n) => n.destination.id !== baga.id));
  assert.equal(nearest[0].destination.id, 'calangute-beach');
});

test('projects India coordinates within SVG viewBox bounds', () => {
  const p = projectIndiaCoords(27.1751, 78.0421, 600, 680);
  assert.ok(p.x > 30 && p.x < 570);
  assert.ok(p.y > 20 && p.y < 660);
});
