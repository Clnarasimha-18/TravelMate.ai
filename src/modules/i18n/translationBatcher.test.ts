import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTranslationStorageKey,
  chunkStrings,
  deduplicateTexts,
  formatSeasonRange,
  interpolateTemplate,
  normalizeTranslationText,
  pruneTranslationCache,
  shouldTranslateText,
} from './translationBatcher';

test('shouldTranslateText skips English, blanks, numbers, URLs, and emails', () => {
  assert.equal(shouldTranslateText('Tirumala Temple', 'en'), false);
  assert.equal(shouldTranslateText('Tirumala Temple', 'hi'), true);
  assert.equal(shouldTranslateText('   ', 'hi'), false);
  assert.equal(shouldTranslateText('348 · 2026', 'te'), false);
  assert.equal(shouldTranslateText('https://example.com', 'fr'), false);
  assert.equal(shouldTranslateText('user@example.com', 'ja'), false);
});

test('normalizeTranslationText and deduplicateTexts clean whitespace and duplicates', () => {
  assert.equal(normalizeTranslationText('  Hello   world \n India  '), 'Hello world India');
  assert.deepEqual(
    deduplicateTexts(['Charminar', '  Charminar ', 'Hampi', '']),
    ['Charminar', 'Hampi'],
  );
});

test('chunkStrings splits by max batch size and total char limit', () => {
  const many = Array.from({ length: 10 }, (_, i) => `Item ${i + 1}`);
  const chunks = chunkStrings(many, 4, 1000);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 4);
  assert.equal(chunks[1].length, 4);
  assert.equal(chunks[2].length, 2);

  const longChunks = chunkStrings(['a'.repeat(50), 'b'.repeat(50), 'c'.repeat(50)], 10, 90);
  assert.equal(longChunks.length, 3);
});

test('pruneTranslationCache bounds cache size keeping newest entries', () => {
  const cache: Record<string, string> = { a: '1', b: '2', c: '3', d: '4' };
  assert.deepEqual(pruneTranslationCache(cache, 2), { c: '3', d: '4' });
  assert.deepEqual(pruneTranslationCache(cache, 10), cache);
});

test('interpolateTemplate safely substitutes placeholders without regex errors', () => {
  assert.equal(interpolateTemplate('Weather in {place}', { place: 'Goa ($1)' }), 'Weather in Goa ($1)');
  assert.equal(interpolateTemplate('Count {count} / {missing}', { count: 42 }), 'Count 42 / {missing}');
  assert.equal(interpolateTemplate('Plain text'), 'Plain text');
});

test('formatSeasonRange and buildTranslationStorageKey format cleanly', () => {
  assert.equal(formatSeasonRange('October to March'), 'October–March');
  assert.equal(formatSeasonRange('Year-round'), 'Year-round');
  assert.equal(buildTranslationStorageKey('HI'), 'travelmate_ai_tr_cache_v1_hi');
});
