import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_DESTINATIONS } from './seedData';
import { ALL_SEED_DESTINATIONS } from './repository';
import {
  computeSearchRelevanceScore,
  countActiveFilters,
  DEFAULT_FILTERS,
  extractCategoryCounts,
  extractUniqueCities,
  extractUniqueCountries,
  extractUniqueStates,
  filterAndSortDestinations,
  hasFreeEntryNoted,
  matchesSeasonFilter,
  parseBestSeasonMonths,
} from './filters';

test('filters destinations by search query matching name and state', () => {
  const results = filterAndSortDestinations(SEED_DESTINATIONS, { query: 'Tirumala' });
  assert.ok(results.length >= 1);
  assert.equal(results[0].id, 'tirumala-temple');

  const apResults = filterAndSortDestinations(SEED_DESTINATIONS, { state: 'Andhra Pradesh' });
  assert.ok(apResults.length >= 5);
  assert.ok(apResults.every((d) => d.state === 'Andhra Pradesh'));
});

test('filters hidden gems correctly', () => {
  const gems = filterAndSortDestinations(SEED_DESTINATIONS, { onlyHiddenGems: true });
  assert.ok(gems.length >= 3);
  assert.ok(gems.every((d) => d.isHiddenGem));
});

test('sorts destinations by popularity descending and name ascending', () => {
  const byPop = filterAndSortDestinations(SEED_DESTINATIONS, { sortBy: 'popular' });
  for (let i = 1; i < byPop.length; i += 1) {
    assert.ok(byPop[i - 1].popularityScore >= byPop[i].popularityScore);
  }

  const byName = filterAndSortDestinations(SEED_DESTINATIONS, { sortBy: 'name-asc' });
  for (let i = 1; i < byName.length; i += 1) {
    assert.ok(byName[i - 1].name.localeCompare(byName[i].name) <= 0);
  }
});

test('extracts sorted unique states, countries, and scoped cities', () => {
  const countries = extractUniqueCountries(ALL_SEED_DESTINATIONS);
  assert.deepEqual(countries, ['India']);

  const states = extractUniqueStates(SEED_DESTINATIONS);
  assert.ok(states.includes('Andhra Pradesh'));
  assert.ok(states.includes('Telangana'));
  const tgCities = extractUniqueCities(SEED_DESTINATIONS, 'Telangana');
  assert.ok(tgCities.includes('Hyderabad'));
  assert.ok(!tgCities.includes('Agra'));
});

test('parses real best-season strings accurately including wrap-around and dual ranges', () => {
  assert.deepEqual(parseBestSeasonMonths('October to March'), [1, 2, 3, 10, 11, 12]);
  assert.deepEqual(parseBestSeasonMonths('October–February'), [1, 2, 10, 11, 12]);
  assert.deepEqual(parseBestSeasonMonths('March–October'), [3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(
    parseBestSeasonMonths('June to September & October to February'),
    [1, 2, 6, 7, 8, 9, 10, 11, 12],
  );
  assert.equal(parseBestSeasonMonths('Year-round').length, 12);
  assert.deepEqual(parseBestSeasonMonths(''), []);

  assert.equal(matchesSeasonFilter('October–February', 'winter'), true);
  assert.equal(matchesSeasonFilter('April–October', 'winter'), false);
  assert.equal(matchesSeasonFilter('Year-round', 'year-round'), true);
  assert.equal(matchesSeasonFilter('October–March', 'year-round'), false);
});

test('ranks search relevance with exact name matches above description matches', () => {
  const exact = ALL_SEED_DESTINATIONS.find((d) => d.id === 'charminar')!;
  const other = ALL_SEED_DESTINATIONS.find((d) => d.id === 'golconda-fort')!;
  assert.ok(
    computeSearchRelevanceScore(exact, 'Charminar') >
      computeSearchRelevanceScore(other, 'Charminar'),
  );

  const ranked = filterAndSortDestinations(ALL_SEED_DESTINATIONS, {
    query: 'Charminar',
    sortBy: 'relevance',
  });
  assert.equal(ranked[0].id, 'charminar');
});

test('filters by multi-word token query, interest, favourites, and free entry noted', () => {
  const multi = filterAndSortDestinations(ALL_SEED_DESTINATIONS, {
    query: 'Hyderabad fort',
    sortBy: 'relevance',
  });
  assert.ok(multi.some((d) => d.id === 'golconda-fort'));

  const unesco = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { interest: 'unesco' });
  assert.ok(unesco.length >= 10);

  const favFiltered = filterAndSortDestinations(
    ALL_SEED_DESTINATIONS,
    { onlyFavourites: true },
    ['tirumala-temple', 'taj-mahal'],
  );
  assert.equal(favFiltered.length, 2);

  const freeOnly = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { budget: 'free-noted' });
  assert.ok(freeOnly.every((d) => hasFreeEntryNoted(d)));
  assert.ok(freeOnly.length > 0);
});

test('computes category counts and active filter count accurately', () => {
  const counts = extractCategoryCounts(ALL_SEED_DESTINATIONS);
  assert.equal(counts.all, ALL_SEED_DESTINATIONS.length);
  assert.ok(counts['temples-spiritual'] > 40);

  assert.equal(countActiveFilters(DEFAULT_FILTERS), 0);
  assert.equal(
    countActiveFilters({
      ...DEFAULT_FILTERS,
      query: 'Hampi',
      season: 'winter',
      onlyFavourites: true,
    }),
    3,
  );
});

test('region queries match strictly without cross-region district leakage', () => {
  const north = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'north', sortBy: 'relevance' });
  assert.ok(north.length > 0);
  assert.ok(north.every((d) => d.region === 'North India'));

  const northIndia = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'North India', sortBy: 'relevance' });
  assert.equal(northIndia.length, north.length);

  const south = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'south', sortBy: 'relevance' });
  assert.ok(south.length > 0);
  assert.ok(south.every((d) => d.region === 'South India'));

  const northeast = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'north east', sortBy: 'relevance' });
  assert.ok(northeast.length > 0);
  assert.ok(northeast.every((d) => d.region === 'Northeast India'));

  const east = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'east india', sortBy: 'relevance' });
  assert.ok(east.length > 0);
  assert.ok(east.every((d) => d.region === 'East India'));

  const west = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'west india', sortBy: 'relevance' });
  assert.ok(west.length > 0);
  assert.ok(west.every((d) => d.region === 'West India'));

  const central = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'central india', sortBy: 'relevance' });
  assert.ok(central.length > 0);
  assert.ok(central.every((d) => d.region === 'Central India'));
});

test('word-prefix matching prevents false substring hits like Nagoa for Goa and supports city aliases', () => {
  const goa = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'goa', sortBy: 'relevance' });
  assert.ok(goa.length > 0);
  assert.ok(goa.every((d) => d.state === 'Goa'));

  const bangalore = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'Bangalore', sortBy: 'relevance' });
  const bengaluru = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'Bengaluru', sortBy: 'relevance' });
  assert.equal(bangalore.length, bengaluru.length);
  assert.ok(bangalore.length > 0);

  const bombay = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'Bombay', sortBy: 'relevance' });
  assert.ok(bombay.length > 0);
  assert.ok(bombay.some((d) => d.city === 'Mumbai'));

  const orissa = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'Orissa', sortBy: 'relevance' });
  const odisha = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'Odisha', sortBy: 'relevance' });
  assert.ok(orissa.length >= odisha.length && odisha.length > 0);
  assert.ok(orissa.some((d) => d.state === 'Odisha'));
  assert.equal(orissa[0].state, 'Odisha');

  const banaras = filterAndSortDestinations(ALL_SEED_DESTINATIONS, { query: 'Banaras', sortBy: 'relevance' });
  assert.ok(banaras.length > 0);
});
