import test from 'node:test';
import assert from 'node:assert/strict';
import {
  destinationFormSchema,
  extractFieldErrors,
  getLocalCurrentMonthIso,
  getLocalTodayIso,
  isSafeHttpUrl,
  isTodayOrFutureTravelValue,
  plannerFormSchema,
} from './validation';

test('validates safe URLs and rejects javascript schemes', () => {
  assert.equal(isSafeHttpUrl('https://upload.wikimedia.org/wikipedia/commons/sample.jpg'), true);
  assert.equal(isSafeHttpUrl('/src/assets/images/test.jpg'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>'), false);
});

test('rejects invalid destination form input with clear field errors', () => {
  const result = destinationFormSchema.safeParse({
    name: 'A',
    state: '',
    city: 'Agra',
    region: 'North India',
    category: 'historical-monuments',
    type: 'Heritage',
    shortDescription: 'Too short',
    description: 'Also short',
    latitude: 99,
    longitude: 10,
    bestSeason: 'Oct-Mar',
    idealDuration: '1 day',
    openingNote: 'Check locally',
    entryFeeNote: 'Check locally',
    officialSourceLabel: 'ASI',
  });
  assert.equal(result.success, false);
  if (!result.success) {
    const errors = extractFieldErrors(result.error);
    assert.ok(errors.name);
    assert.ok(errors.state);
    assert.ok(errors.latitude);
  }
});

test('accepts valid planner form input', () => {
  const result = plannerFormSchema.safeParse({
    startingLocation: 'Hyderabad',
    destination: 'Tirumala Temple',
    days: 3,
    travellers: 4,
    budgetLevel: 'Moderate',
    interests: ['Temples', 'Food'],
  });
  assert.equal(result.success, true);
});

test('allows only today/current month or future travel dates and months', () => {
  const fixedNow = new Date(2026, 11, 29); // Dec 29, 2026
  assert.equal(getLocalTodayIso(fixedNow), '2026-12-29');
  assert.equal(getLocalCurrentMonthIso(fixedNow), '2026-12');

  assert.equal(isTodayOrFutureTravelValue('', fixedNow), true);
  assert.equal(isTodayOrFutureTravelValue('2026-12-29', fixedNow), true);
  assert.equal(isTodayOrFutureTravelValue('2027-01-15', fixedNow), true);
  assert.equal(isTodayOrFutureTravelValue('2026-12-28', fixedNow), false);
  assert.equal(isTodayOrFutureTravelValue('2026-12', fixedNow), true);
  assert.equal(isTodayOrFutureTravelValue('2027-03', fixedNow), true);
  assert.equal(isTodayOrFutureTravelValue('2026-11', fixedNow), false);

  const pastRes = plannerFormSchema.safeParse({
    startingLocation: 'Hyderabad',
    destination: 'Tirumala Temple',
    days: 3,
    travellers: 2,
    budgetLevel: 'Moderate',
    travelDate: '2020-01-01',
    interests: ['Temples'],
  });
  assert.equal(pastRes.success, false);
});
