import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HD_PHOTO_ASSETS,
  buildPhotoLookupUrl,
  getCategoryFallbackHdPhoto,
  normalizeLegacyImageUrl,
} from './photoResolver';

test('upgrades legacy miniature JPG paths to HD photos', () => {
  assert.equal(
    normalizeLegacyImageUrl('/src/assets/images/dest_charminar_1798007730129.jpg'),
    HD_PHOTO_ASSETS.charminar,
  );
  assert.equal(
    normalizeLegacyImageUrl('/src/assets/images/dest_nohkalikai_falls_1798007729825.jpg'),
    HD_PHOTO_ASSETS.nohkalikaiFalls,
  );
  assert.equal(
    normalizeLegacyImageUrl('/src/assets/images/dest_taj_mahal_1797928027575.jpg'),
    '/src/assets/images/dest_taj_mahal_1797928027575.jpg',
  );
});

test('returns deterministic local HD fallback photos by category', () => {
  const a = getCategoryFallbackHdPhoto({ id: 'sample-beach', category: 'beaches-islands' });
  const b = getCategoryFallbackHdPhoto({ id: 'sample-beach', category: 'beaches-islands' });
  assert.equal(a, b);
  assert.equal(a, HD_PHOTO_ASSETS.goaBeach);

  const fall = getCategoryFallbackHdPhoto({ id: 'any-waterfall', category: 'waterfalls' });
  assert.equal(fall, HD_PHOTO_ASSETS.nohkalikaiFalls);
});

test('encodes lookup URL safely with name, city, and state', () => {
  const url = buildPhotoLookupUrl({
    name: 'Golden Temple (Harmandir Sahib)',
    city: 'Amritsar',
    state: 'Punjab',
  });
  assert.ok(url.startsWith('/api/destination-photo?'));
  const parsed = new URL(`http://localhost:3000${url}`);
  assert.equal(parsed.searchParams.get('name'), 'Golden Temple (Harmandir Sahib)');
  assert.equal(parsed.searchParams.get('city'), 'Amritsar');
  assert.equal(parsed.searchParams.get('state'), 'Punjab');
});
