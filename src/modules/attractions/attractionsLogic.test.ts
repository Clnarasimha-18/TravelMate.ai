import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCombinedDestinationAttractions,
  buildHubSpokeConnections,
  cleanAttractionSearchQuery,
  computeBoundsForLocations,
  computeImageBackupSummary,
  extractAddressPartsFromComponents,
  filterVisibleAttractions,
  formatRouteDuration,
  getGoogleMapsDirectionsUrl,
  getRouteSpokeColor,
  haversineDistanceKm,
  inferBackupStatusFromUrl,
  inferIndiaRegionFromState,
  isApproximateAttraction,
  isDerivedAttraction,
  isQuotaOrAuthError,
  isSafeImageAssetUrl,
  planDestinationDelete,
  projectPointsToViewport,
  reorderAttractions,
  resolveLocalizedField,
  slugifySafeId,
  sortAttractionsByOrder,
  validateGlobalCoordinates,
} from './attractionsLogic.ts';
import type { Attraction, Destination, ImageBackupRecord } from '../../types/domain.ts';

function makeAttraction(overrides: Partial<Attraction> & Pick<Attraction, 'id' | 'parentDestinationId' | 'name'>): Attraction {
  return {
    category: 'temples-spiritual',
    shortDescription: 'Landmark attraction',
    description: 'Detailed attraction overview',
    country: 'India',
    state: 'Andhra Pradesh',
    city: 'Tirupati',
    locationName: 'Tirupati, Andhra Pradesh',
    latitude: 13.6288,
    longitude: 79.4192,
    galleryUrls: [],
    displayOrder: 0,
    status: 'published',
    ...overrides,
  };
}

describe('attractionsLogic', () => {
  it('calculates accurate great-circle straight-line distance in km', () => {
    // Tirupati to Tirumala ~10–11 km straight line (distinct coordinates!)
    const km = haversineDistanceKm(13.6288, 79.4192, 13.6833, 79.3472);
    assert.ok(km > 8 && km < 12, `Expected ~9.9 km, got ${km}`);
    assert.equal(haversineDistanceKm(13.6288, 79.4192, 13.6288, 79.4192), 0);
  });

  it('validates global coordinates safely', () => {
    assert.equal(validateGlobalCoordinates(13.6833, 79.3472), true);
    assert.equal(validateGlobalCoordinates(48.8566, 2.3522), true);
    assert.equal(validateGlobalCoordinates(91, 79.3472), false);
    assert.equal(validateGlobalCoordinates(13.6, -181), false);
    assert.equal(validateGlobalCoordinates(Number.NaN, 79), false);
  });

  it('isolates attractions by parent destination and hides drafts from visitors', () => {
    const items = [
      makeAttraction({ id: 'a1', parentDestinationId: 'tirupati', name: 'Sri Venkateswara Temple', displayOrder: 1, status: 'published' }),
      makeAttraction({ id: 'a2', parentDestinationId: 'tirupati', name: 'Draft Shrine', displayOrder: 0, status: 'draft' }),
      makeAttraction({ id: 'a3', parentDestinationId: 'tirupati', name: 'Padmavathi Temple', displayOrder: 2, status: 'published' }),
      makeAttraction({ id: 'b1', parentDestinationId: 'hyderabad', name: 'Charminar', displayOrder: 0, status: 'published' }),
    ];

    const visitorView = filterVisibleAttractions(items, 'tirupati', false);
    assert.deepEqual(visitorView.map((a) => a.id), ['a1', 'a3']);

    const adminView = filterVisibleAttractions(items, 'tirupati', true);
    assert.deepEqual(adminView.map((a) => a.id), ['a2', 'a1', 'a3']);
  });

  it('sorts and reorders attractions without losing displayOrder integrity', () => {
    const items = [
      makeAttraction({ id: 'a1', parentDestinationId: 'tirupati', name: 'First', displayOrder: 0 }),
      makeAttraction({ id: 'a2', parentDestinationId: 'tirupati', name: 'Second', displayOrder: 1 }),
      makeAttraction({ id: 'a3', parentDestinationId: 'tirupati', name: 'Third', displayOrder: 2 }),
    ];

    const movedUp = reorderAttractions(items, 'a3', 'up');
    assert.deepEqual(movedUp.map((a) => `${a.id}:${a.displayOrder}`), ['a1:0', 'a3:1', 'a2:2']);

    const sorted = sortAttractionsByOrder(movedUp);
    assert.deepEqual(sorted.map((a) => a.id), ['a1', 'a3', 'a2']);
  });

  it('resolves exact verified translations before falling back to English', () => {
    const translations = {
      te: { name: 'శ్రీ వేంకటేశ్వర ఆలయం', shortDescription: 'తిరుమల కొండపై ప్రసిద్ధ దేవాలయం' },
      hi: { name: 'श्री वेंकटेश्वर मंदिर' },
    };
    assert.equal(resolveLocalizedField(translations, 'te', 'name', 'Sri Venkateswara Temple'), 'శ్రీ వేంకటేశ్వర ఆలయం');
    assert.equal(resolveLocalizedField(translations, 'te-IN', 'name', 'Sri Venkateswara Temple'), 'శ్రీ వేంకటేశ్వర ఆలయం');
    assert.equal(resolveLocalizedField(translations, 'hi', 'shortDescription', 'Hilltop shrine'), 'Hilltop shrine');
    assert.equal(resolveLocalizedField(translations, 'fr', 'name', 'Sri Venkateswara Temple'), 'Sri Venkateswara Temple');
  });

  it('extracts city, district, state, and country from Google Places addressComponents', () => {
    const parsed = extractAddressPartsFromComponents([
      { longText: 'Tirupati', types: ['locality', 'political'] },
      { longText: 'Tirupati District', types: ['administrative_area_level_3', 'political'] },
      { longText: 'Andhra Pradesh', types: ['administrative_area_level_1', 'political'] },
      { longText: 'India', types: ['country', 'political'] },
    ]);
    assert.deepEqual(parsed, {
      city: 'Tirupati',
      district: 'Tirupati District',
      state: 'Andhra Pradesh',
      country: 'India',
    });
  });

  it('infers region from Indian states and plans cascade vs detach deletion', () => {
    assert.equal(inferIndiaRegionFromState('Andhra Pradesh'), 'South India');
    assert.equal(inferIndiaRegionFromState('Rajasthan'), 'North India');
    assert.equal(inferIndiaRegionFromState('Maharashtra'), 'West India');
    assert.equal(inferIndiaRegionFromState('Assam'), 'Northeast India');

    const attrs = [
      makeAttraction({ id: 'a1', parentDestinationId: 'tirupati', name: 'One' }),
      makeAttraction({ id: 'a2', parentDestinationId: 'tirupati', name: 'Two' }),
      makeAttraction({ id: 'b1', parentDestinationId: 'goa', name: 'Beach' }),
    ];
    assert.deepEqual(planDestinationDelete(attrs, 'tirupati', 'cascade').toDeleteIds, ['a1', 'a2']);
    assert.deepEqual(planDestinationDelete(attrs, 'tirupati', 'detach').toDetachIds, ['a1', 'a2']);
    assert.deepEqual(planDestinationDelete(attrs, 'tirupati', 'cancel').toDeleteIds, []);
  });

  it('computes image backup summary and validates safe asset URLs', () => {
    assert.equal(isSafeImageAssetUrl('https://upload.wikimedia.org/a.jpg'), true);
    assert.equal(isSafeImageAssetUrl('/photos/temple.jpg'), true);
    assert.equal(isSafeImageAssetUrl('data:image/png;base64,abc'), false);
    assert.equal(isSafeImageAssetUrl('javascript:alert(1)'), false);

    assert.equal(inferBackupStatusFromUrl('/assets/local.jpg'), 'backed_up');
    assert.equal(inferBackupStatusFromUrl('https://example.com/a.jpg'), 'external');
    assert.equal(inferBackupStatusFromUrl(''), 'missing');

    const destinations = [
      { id: 'd1', imageUrl: '/assets/d1.jpg' },
      { id: 'd2', imageUrl: 'https://example.com/d2.jpg' },
    ] as Destination[];
    const attractions = [
      makeAttraction({ id: 'a1', parentDestinationId: 'd1', name: 'One', imageUrl: '' }),
    ];
    const backups: ImageBackupRecord[] = [
      {
        id: 'destination-d2',
        entityType: 'destination',
        entityId: 'd2',
        entityName: 'D2',
        originalUrl: 'https://example.com/d2.jpg',
        backupUrl: '/backups/d2.jpg',
        attribution: 'CC BY',
        license: 'CC-BY-4.0',
        backupStatus: 'backed_up',
        notes: 'Verified',
        updatedBy: 'admin1',
        updatedAt: '2026-12-24T00:00:00Z',
      },
    ];
    const summary = computeImageBackupSummary(destinations, attractions, backups);
    assert.deepEqual(summary, {
      total: 3,
      backedUp: 2,
      pending: 0,
      external: 0,
      missing: 1,
      broken: 0,
    });
    assert.equal(slugifySafeId('Sri Venkateswara Temple!'), 'sri-venkateswara-temple');
  });

  for (const count of [1, 4, 10, 20]) {
    it(`builds ${count} independent hub-and-spoke connections and fits viewport bounds`, () => {
      const mainDest = {
        id: 'tirupati',
        latitude: 13.6288,
        longitude: 79.4192,
      };
      const attractions = Array.from({ length: count }, (_, idx) => {
        const angle = (idx / Math.max(1, count)) * Math.PI * 2;
        const radius = 0.04 + (idx % 3) * 0.035;
        return makeAttraction({
          id: `attr-${idx + 1}`,
          parentDestinationId: 'tirupati',
          name: `Attraction ${idx + 1}`,
          latitude: mainDest.latitude + Math.sin(angle) * radius,
          longitude: mainDest.longitude + Math.cos(angle) * radius,
          displayOrder: idx,
        });
      });

      const connections = buildHubSpokeConnections(mainDest, attractions);
      assert.equal(connections.length, count);

      // Every single spoke MUST originate at the main destination and target a unique attraction
      const seenTargets = new Set<string>();
      for (const conn of connections) {
        assert.equal(conn.origin.lat, mainDest.latitude);
        assert.equal(conn.origin.lng, mainDest.longitude);
        assert.ok(!seenTargets.has(conn.attractionId), 'Each attraction must have one independent spoke');
        seenTargets.add(conn.attractionId);
        assert.ok(conn.straightLineKm > 0);
        // Ensure edge ID reflects main -> attraction, never attraction -> attraction
        assert.equal(conn.id, `tirupati->${conn.attractionId}`);
      }

      // Bounds must strictly contain main destination and EVERY attraction
      const attractionPoints = attractions.map((a) => ({ lat: a.latitude, lng: a.longitude }));
      const mainPoint = { lat: mainDest.latitude, lng: mainDest.longitude };
      const bounds = computeBoundsForLocations(mainPoint, attractionPoints);
      for (const pt of [mainPoint, ...attractionPoints]) {
        assert.ok(pt.lat <= bounds.north && pt.lat >= bounds.south);
        assert.ok(pt.lng <= bounds.east && pt.lng >= bounds.west);
      }

      // Viewport projection keeps every point inside the padded SVG canvas
      const width = 800;
      const height = 460;
      const padding = 50;
      const project = projectPointsToViewport([mainPoint, ...attractionPoints], width, height, padding);
      for (const pt of [mainPoint, ...attractionPoints]) {
        const xy = project(pt);
        assert.ok(xy.x >= padding - 1 && xy.x <= width - padding + 1, `x=${xy.x} out of bounds`);
        assert.ok(xy.y >= padding - 1 && xy.y <= height - padding + 1, `y=${xy.y} out of bounds`);
      }
    });
  }

  it('filters invalid coordinates from hub-and-spoke connections and handles identical points', () => {
    const mainDest = { id: 'tirupati', latitude: 13.6288, longitude: 79.4192 };
    const attrs = [
      makeAttraction({ id: 'same', parentDestinationId: 'tirupati', name: 'Same Spot', latitude: 13.6288, longitude: 79.4192 }),
      makeAttraction({ id: 'bad', parentDestinationId: 'tirupati', name: 'Bad Coords', latitude: 999, longitude: 79.4 }),
    ];
    const connections = buildHubSpokeConnections(mainDest, attrs);
    assert.equal(connections.length, 1);
    assert.equal(connections[0].attractionId, 'same');

    const bounds = computeBoundsForLocations(
      { lat: mainDest.latitude, lng: mainDest.longitude },
      [{ lat: mainDest.latitude, lng: mainDest.longitude }],
    );
    assert.ok(bounds.north > bounds.south);
    assert.ok(bounds.east > bounds.west);

    const project = projectPointsToViewport([{ lat: 13.6288, lng: 79.4192 }], 600, 400, 40);
    assert.deepEqual(project({ lat: 13.6288, lng: 79.4192 }), { x: 300, y: 200 });
  });

  it('formats route durations, spoke highlight styles, directions URLs, and quota detection', () => {
    assert.equal(formatRouteDuration(null), '');
    assert.equal(formatRouteDuration(0), '');
    assert.equal(formatRouteDuration(18 * 60000), '18 min');
    assert.equal(formatRouteDuration(60 * 60000), '1 hr');
    assert.equal(formatRouteDuration(85 * 60000), '1 hr 25 min');

    const activeStyle = getRouteSpokeColor(0, true, true);
    const dimmedStyle = getRouteSpokeColor(1, false, true);
    const defaultStyle = getRouteSpokeColor(1, false, false);
    assert.ok(activeStyle.weight > defaultStyle.weight);
    assert.ok(activeStyle.zIndex > defaultStyle.zIndex);
    assert.ok(dimmedStyle.opacity < defaultStyle.opacity);

    const url = getGoogleMapsDirectionsUrl({ lat: 13.6288, lng: 79.4192 }, { lat: 13.6833, lng: 79.3472 }, 'WALKING');
    assert.ok(url.includes('travelmode=walking'));
    assert.ok(url.includes('13.6288%2C79.4192'));
    assert.ok(url.includes('13.6833%2C79.3472'));

    assert.equal(isQuotaOrAuthError(new Error('429 RESOURCE_EXHAUSTED')), true);
    assert.equal(isQuotaOrAuthError(new Error('Network timeout')), false);
  });

  it('cleans descriptive attraction queries and combines all key attractions with the main destination', () => {
    assert.equal(cleanAttractionSearchQuery('Mehtab Bagh across the Yamuna'), 'Mehtab Bagh');
    assert.equal(cleanAttractionSearchQuery('Chowmahalla Palace nearby'), 'Chowmahalla Palace');
    assert.equal(cleanAttractionSearchQuery('Rajmachi Fort trail'), 'Rajmachi Fort');

    const dest = {
      id: 'taj-mahal',
      name: 'Taj Mahal',
      category: 'historical-monuments' as const,
      country: 'India',
      state: 'Uttar Pradesh',
      city: 'Agra',
      latitude: 27.1751,
      longitude: 78.0421,
      attractions: [
        'Main Mausoleum',
        'Charbagh Gardens',
        'Red Sandstone Mosque',
        'Mehtab Bagh across the Yamuna',
      ],
    };

    const published = [
      makeAttraction({
        id: 'pub-mosque',
        parentDestinationId: 'taj-mahal',
        name: 'Red Sandstone Mosque',
        latitude: 27.1749,
        longitude: 78.0408,
      }),
    ];

    const combined = buildCombinedDestinationAttractions(dest, published, {
      'Mehtab Bagh across the Yamuna': {
        lat: 27.17905,
        lng: 78.04208,
        displayName: 'Mehtab Bagh, Agra',
      },
      // Intentionally out-of-range coord (>45 km away) must be rejected cleanly
      'Charbagh Gardens': {
        lat: 28.6139,
        lng: 77.209,
        displayName: 'Wrong City',
      },
    });

    assert.equal(combined.length, 4);
    assert.equal(combined[0].id, 'pub-mosque');
    assert.equal(isDerivedAttraction(combined[0]), false);

    const mehtab = combined.find((a) => a.name === 'Mehtab Bagh across the Yamuna');
    assert.ok(mehtab);
    assert.equal(mehtab.latitude, 27.17905);
    assert.equal(isDerivedAttraction(mehtab), true);
    assert.equal(isApproximateAttraction(mehtab), false);

    const charbagh = combined.find((a) => a.name === 'Charbagh Gardens');
    assert.ok(charbagh);
    assert.equal(isApproximateAttraction(charbagh), true);
    const dist = haversineDistanceKm(dest.latitude, dest.longitude, charbagh.latitude, charbagh.longitude);
    assert.ok(dist > 0.2 && dist < 1.5, `Expected approx offset near Taj Mahal, got ${dist} km`);

    const connections = buildHubSpokeConnections(dest, combined);
    assert.equal(connections.length, 4);
  });
});
