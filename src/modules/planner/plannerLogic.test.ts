import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_SEED_DESTINATIONS } from '../destinations/repository';
import type { GeneratedItinerary } from '../../types/domain';
import {
  buildDestinationGroundingNote,
  buildRelevantCatalogContext,
  findMentionedDestinations,
  formatItineraryPlainText,
  matchItineraryDestinationIds,
} from './plannerLogic';

test('buildRelevantCatalogContext stays strictly within maxChars and prioritizes matching state/places', () => {
  const ctx = buildRelevantCatalogContext(
    ALL_SEED_DESTINATIONS,
    'What are the best temples in Andhra Pradesh near Tirupati?',
    1400,
  );
  assert.ok(ctx.length > 0);
  assert.ok(ctx.length <= 1400, `Expected <= 1400 chars, got ${ctx.length}`);
  assert.ok(ctx.includes('Tirumala Temple'));
  assert.ok(ctx.includes('Andhra Pradesh'));
});

test('buildRelevantCatalogContext handles empty queries cleanly', () => {
  const ctx = buildRelevantCatalogContext(ALL_SEED_DESTINATIONS, '', 1000);
  assert.ok(ctx.length > 0);
  assert.ok(ctx.length <= 1000);
});

test('findMentionedDestinations finds exact catalog places with word boundaries and no duplicates', () => {
  const text =
    'Start your heritage day at Charminar, explore Golconda Fort in the afternoon, and mention Charminar again for evening shopping.';
  const mentioned = findMentionedDestinations(text, ALL_SEED_DESTINATIONS, 6);
  const ids = mentioned.map((d) => d.id);
  assert.deepEqual(ids.slice(0, 2), ['charminar', 'golconda-fort']);
  assert.equal(ids.filter((id) => id === 'charminar').length, 1);
});

test('matchItineraryDestinationIds and formatItineraryPlainText include all itinerary sections', () => {
  const sample: GeneratedItinerary = {
    id: 'trip-1',
    title: 'Hyderabad Heritage Weekend',
    destinationName: 'Charminar',
    startingLocation: 'Hyderabad',
    daysCount: 2,
    travellers: 2,
    budgetLevel: 'Moderate',
    estimatedBudgetSummary: 'Approx. INR 4,000–6,000 per person',
    days: [
      {
        day: 1,
        title: 'Old City Icons',
        summary: 'Historic landmarks and bazaar lanes.',
        items: [
          {
            timeOfDay: 'Morning',
            place: 'Charminar',
            activity: 'Explore the arches and surrounding streets.',
            duration: '2 hours',
            estimatedCostNote: 'Verify current ASI ticket fees',
            tip: 'Arrive early before peak midday crowds.',
          },
          {
            timeOfDay: 'Afternoon',
            place: 'Golconda Fort',
            activity: 'Walk the acoustic ramparts.',
            duration: '3 hours',
            estimatedCostNote: 'Verify current ASI fees',
            tip: 'Carry water and comfortable shoes.',
          },
        ],
      },
    ],
    nearbySuggestions: ['Salar Jung Museum'],
    alternatives: ['Warangal Fort'],
    travelNotes: ['Confirm monument hours on official portals before departure.'],
    createdAt: '2026-12-23T00:00:00.000Z',
  };

  const ids = matchItineraryDestinationIds(sample, ALL_SEED_DESTINATIONS);
  assert.ok(ids.includes('charminar'));
  assert.ok(ids.includes('golconda-fort'));

  const text = formatItineraryPlainText(sample);
  assert.ok(text.includes('Hyderabad Heritage Weekend'));
  assert.ok(text.includes('Nearby additions:'));
  assert.ok(text.includes('Salar Jung Museum'));
  assert.ok(text.includes('Alternative destinations:'));
  assert.ok(text.includes('Travel & verification notes:'));
  assert.ok(text.includes('Confirm monument hours'));
});

test('buildDestinationGroundingNote returns factual info for catalog matches and empty string otherwise', () => {
  const note = buildDestinationGroundingNote('Tirumala Temple', ALL_SEED_DESTINATIONS);
  assert.ok(note.includes('Andhra Pradesh'));
  assert.ok(note.includes('Best season:'));

  const empty = buildDestinationGroundingNote('Completely Unknown Galaxy Place XYZ', ALL_SEED_DESTINATIONS);
  assert.equal(empty, '');
});
