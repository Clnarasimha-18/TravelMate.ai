import assert from 'node:assert/strict';
import test from 'node:test';
import type { Destination, PlaceSuggestion } from '../../types/domain';
import { placeSuggestionCreateSchema, placeSuggestionUpdateSchema } from '../../lib/firestoreValidation';
import {
  buildAttractionsFromSuggestion,
  buildDestinationFromSuggestion,
  computeSuggestionStats,
  filterPlaceSuggestions,
  findDuplicateDestinations,
  formatWhatsAppSuggestionMessage,
  generateSuggestionRefId,
  isSafeExternalHttpsUrl,
  extractPlaceNameFromGoogleMapsUrl,
  inferCategoryFromPlaceText,
  parseCoordsFromGoogleMapsUrl,
  SUBMISSION_CONFIRMATION_MESSAGE,
} from './placeSuggestionsLogic';

const sampleDestinations: Destination[] = [
  {
    id: 'hampi',
    slug: 'hampi',
    name: 'Hampi',
    country: 'India',
    state: 'Karnataka',
    district: 'Vijayanagara',
    city: 'Hampi',
    region: 'South India',
    category: 'historical-monuments',
    type: 'Heritage',
    shortDescription: 'UNESCO ruins.',
    description: 'UNESCO ruins.',
    latitude: 15.335,
    longitude: 76.46,
    popularityScore: 95,
    isFeatured: true,
    isTrending: true,
    isHiddenGem: false,
    galleryUrls: [],
    attractions: [],
    nearbyIds: [],
    travelTips: [],
    tags: [],
    visitingInfo: {
      bestSeason: 'Oct–Feb',
      idealDuration: '2 days',
      openingNote: 'Daily',
      entryFeeNote: 'Ticketed',
      officialSourceLabel: 'ASI',
    },
    verificationStatus: 'verified-overview',
  },
  {
    id: 'araku-valley',
    slug: 'araku-valley',
    name: 'Araku Valley',
    country: 'India',
    state: 'Andhra Pradesh',
    district: 'Alluri Sitharama Raju',
    city: 'Araku',
    region: 'South India',
    category: 'hill-stations',
    type: 'Nature',
    shortDescription: 'Coffee hills.',
    description: 'Coffee hills.',
    latitude: 18.3273,
    longitude: 82.8775,
    popularityScore: 88,
    isFeatured: false,
    isTrending: false,
    isHiddenGem: false,
    galleryUrls: [],
    attractions: [],
    nearbyIds: [],
    travelTips: [],
    tags: [],
    visitingInfo: {
      bestSeason: 'Oct–Mar',
      idealDuration: '2 days',
      openingNote: 'Daily',
      entryFeeNote: 'Free',
      officialSourceLabel: 'AP Tourism',
    },
    verificationStatus: 'verified-overview',
  },
];

const baseSuggestion: PlaceSuggestion = {
  suggestionId: 'TM-SUG-20261225-AB12CD',
  placeName: 'Kondaveedu Fort',
  category: 'forts-palaces',
  description: 'Historic hill fort with scenic trek trails and ancient gateways.',
  whyAdd: 'Important heritage landmark not yet listed.',
  country: 'India',
  state: 'Andhra Pradesh',
  district: 'Palnadu',
  city: 'Phirangipuram',
  locationName: 'Kondaveedu Fort, Palnadu, Andhra Pradesh',
  latitude: 16.2564,
  longitude: 80.2647,
  mapLink: 'https://maps.google.com/?q=16.2564,80.2647',
  submittedImageReference: 'https://images.example.com/kondaveedu.jpg',
  optionalContactEmail: 'visitor@example.com',
  suggestedAttractions: [
    {
      id: 'attr-1',
      name: 'Ghat Road Viewpoint',
      category: 'mountains-valleys',
      shortDescription: 'Scenic hilltop viewpoint along the hairpin climb.',
      locationName: 'Kondaveedu Ghat Viewpoint',
      latitude: 16.2591,
      longitude: 80.2612,
      bestVisitingTime: 'Sunrise or late afternoon',
      imageUrl: 'https://images.example.com/viewpoint.jpg',
    },
    {
      id: 'attr-2',
      name: 'Katha Vedika Ruins',
      category: 'historical-monuments',
      shortDescription: 'Historic stone amphitheatre ruins inside the fort walls.',
      locationName: 'Upper Fort Plateau',
      latitude: 16.255,
      longitude: 80.266,
      bestVisitingTime: 'Morning',
      imageUrl: '',
    },
  ],
  status: 'pending',
  submittedAt: '2026-12-25T08:00:00.000Z',
  adminNotes: '',
};

test('generateSuggestionRefId produces Firestore-safe unique TM-SUG IDs', () => {
  const id1 = generateSuggestionRefId(new Date('2026-12-25T00:00:00Z'));
  const id2 = generateSuggestionRefId(new Date('2026-12-25T00:00:00Z'));
  assert.match(id1, /^TM-SUG-20261225-[A-Z0-9]{6}$/);
  assert.match(id2, /^TM-SUG-20261225-[A-Z0-9]{6}$/);
  assert.notEqual(id1, id2);
});

test('confirmation message matches required visitor copy', () => {
  assert.equal(
    SUBMISSION_CONFIRMATION_MESSAGE,
    'Thank you for helping TravelMate AI discover new places! Your suggestion has been submitted for verification.',
  );
});

test('isSafeExternalHttpsUrl allows empty and https URLs, rejects unsafe schemes', () => {
  assert.equal(isSafeExternalHttpsUrl(''), true);
  assert.equal(isSafeExternalHttpsUrl('https://maps.google.com/?q=1,2'), true);
  assert.equal(isSafeExternalHttpsUrl('http://insecure.example.com'), false);
  assert.equal(isSafeExternalHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalHttpsUrl('data:image/png;base64,AAAA'), false);
});

test('Zod create schema enforces pending status, valid coords, safe URLs, and email format', () => {
  const valid = placeSuggestionCreateSchema.safeParse({
    suggestionId: baseSuggestion.suggestionId,
    placeName: baseSuggestion.placeName,
    category: baseSuggestion.category,
    description: baseSuggestion.description,
    whyAdd: baseSuggestion.whyAdd,
    country: baseSuggestion.country,
    state: baseSuggestion.state,
    district: baseSuggestion.district,
    city: baseSuggestion.city,
    locationName: baseSuggestion.locationName,
    latitude: baseSuggestion.latitude,
    longitude: baseSuggestion.longitude,
    mapLink: baseSuggestion.mapLink,
    submittedImageReference: baseSuggestion.submittedImageReference,
    optionalContactEmail: '',
    status: 'pending',
    adminNotes: '',
  });
  assert.equal(valid.success, true);

  const badStatus = placeSuggestionCreateSchema.safeParse({
    ...valid.data,
    status: 'approved',
  });
  assert.equal(badStatus.success, false);

  const badImage = placeSuggestionCreateSchema.safeParse({
    ...valid.data,
    submittedImageReference: 'data:image/jpeg;base64,1234',
  });
  assert.equal(badImage.success, false);

  const badCoords = placeSuggestionCreateSchema.safeParse({
    ...valid.data,
    latitude: 120,
  });
  assert.equal(badCoords.success, false);

  const badEmail = placeSuggestionCreateSchema.safeParse({
    ...valid.data,
    optionalContactEmail: 'not-an-email',
  });
  assert.equal(badEmail.success, false);

  const validUpdate = placeSuggestionUpdateSchema.safeParse({
    ...valid.data,
    status: 'approved',
    reviewedBy: 'admin-uid-123',
    publishedDestinationId: 'kondaveedu-fort',
  });
  assert.equal(validUpdate.success, true);
});

test('findDuplicateDestinations catches exact, same-name, and nearby similar matches', () => {
  const exact = findDuplicateDestinations(
    { placeName: 'hampi', city: 'Hampi', state: 'Karnataka', latitude: 15.335, longitude: 76.46 },
    sampleDestinations,
  );
  assert.equal(exact.length, 1);
  assert.equal(exact[0].reason, 'exact-name-and-city');

  const nearby = findDuplicateDestinations(
    { placeName: 'Araku Coffee Valley', city: 'Visakhapatnam', state: 'Andhra Pradesh', latitude: 18.33, longitude: 82.88 },
    sampleDestinations,
  );
  assert.equal(nearby.length, 1);
  assert.equal(nearby[0].reason, 'nearby-similar-name');

  const fresh = findDuplicateDestinations(baseSuggestion, sampleDestinations);
  assert.equal(fresh.length, 0);
});

test('computeSuggestionStats and filterPlaceSuggestions work across all filters', () => {
  const list: PlaceSuggestion[] = [
    baseSuggestion,
    { ...baseSuggestion, suggestionId: 'TM-SUG-2', placeName: 'Bhedaghat', state: 'Madhya Pradesh', city: 'Jabalpur', category: 'waterfalls', status: 'approved' },
    { ...baseSuggestion, suggestionId: 'TM-SUG-3', placeName: 'Spam Entry', state: 'Goa', city: 'Panaji', category: 'beaches-islands', status: 'rejected' },
    { ...baseSuggestion, suggestionId: 'TM-SUG-4', placeName: 'Hampi', state: 'Karnataka', city: 'Hampi', category: 'historical-monuments', status: 'duplicate' },
  ];
  const stats = computeSuggestionStats(list);
  assert.deepEqual(stats, { total: 4, pending: 1, approved: 1, rejected: 1, duplicate: 1 });

  const filtered = filterPlaceSuggestions(list, {
    status: 'pending',
    category: 'forts-palaces',
    state: 'Andhra Pradesh',
    city: 'Palnadu',
    query: 'kondaveedu',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].suggestionId, baseSuggestion.suggestionId);
});

test('buildDestinationFromSuggestion maps verified suggestion to valid Destination record', () => {
  const dest = buildDestinationFromSuggestion(baseSuggestion, 'admin-uid', {
    status: 'published',
    nowIso: '2026-12-25T09:00:00.000Z',
    existingIds: new Set(['kondaveedu-fort']),
  });
  assert.equal(dest.id, 'kondaveedu-fort-12cd');
  assert.equal(dest.status, 'published');
  assert.equal(dest.region, 'South India');
  assert.equal(dest.type, 'Heritage');
  assert.equal(dest.imageUrl, baseSuggestion.submittedImageReference);
  assert.equal(dest.createdBy, 'admin-uid');
  assert.equal(dest.visitingInfo.officialSourceUrl, baseSuggestion.mapLink);
  assert.deepEqual(dest.attractions, ['Ghat Road Viewpoint', 'Katha Vedika Ruins']);
});

test('Zod enforces max 10 safe suggestedAttractions and maps them to linked Attraction records', () => {
  const tooMany = Array.from({ length: 11 }, (_, i) => ({
    ...baseSuggestion.suggestedAttractions[0],
    id: `attr-${i}`,
    name: `Spot ${i + 1}`,
  }));
  const overLimit = placeSuggestionCreateSchema.safeParse({
    suggestionId: baseSuggestion.suggestionId,
    placeName: baseSuggestion.placeName,
    category: baseSuggestion.category,
    description: baseSuggestion.description,
    whyAdd: baseSuggestion.whyAdd,
    country: baseSuggestion.country,
    state: baseSuggestion.state,
    district: baseSuggestion.district,
    city: baseSuggestion.city,
    locationName: baseSuggestion.locationName,
    latitude: baseSuggestion.latitude,
    longitude: baseSuggestion.longitude,
    mapLink: baseSuggestion.mapLink,
    submittedImageReference: baseSuggestion.submittedImageReference,
    optionalContactEmail: '',
    suggestedAttractions: tooMany,
    status: 'pending',
    adminNotes: '',
  });
  assert.equal(overLimit.success, false);

  const unsafeAttrUrl = placeSuggestionCreateSchema.safeParse({
    suggestionId: baseSuggestion.suggestionId,
    placeName: baseSuggestion.placeName,
    category: baseSuggestion.category,
    description: baseSuggestion.description,
    whyAdd: baseSuggestion.whyAdd,
    country: baseSuggestion.country,
    state: baseSuggestion.state,
    district: baseSuggestion.district,
    city: baseSuggestion.city,
    locationName: baseSuggestion.locationName,
    latitude: baseSuggestion.latitude,
    longitude: baseSuggestion.longitude,
    mapLink: baseSuggestion.mapLink,
    submittedImageReference: '',
    optionalContactEmail: '',
    suggestedAttractions: [
      { ...baseSuggestion.suggestedAttractions[0], imageUrl: 'javascript:alert(1)' },
    ],
    status: 'pending',
    adminNotes: '',
  });
  assert.equal(unsafeAttrUrl.success, false);

  const mapped = buildAttractionsFromSuggestion(baseSuggestion, 'kondaveedu-fort', 'admin-uid', {
    status: 'published',
    nowIso: '2026-12-25T09:00:00.000Z',
  });
  assert.equal(mapped.length, 2);
  assert.equal(mapped[0].parentDestinationId, 'kondaveedu-fort');
  assert.equal(mapped[0].displayOrder, 0);
  assert.equal(mapped[0].city, 'Phirangipuram');
  assert.equal(mapped[0].imageUrl, 'https://images.example.com/viewpoint.jpg');
  assert.equal(mapped[1].displayOrder, 1);
  assert.equal(mapped[1].imageUrl, undefined);
});

test('parseCoordsFromGoogleMapsUrl extracts valid coordinates from common link formats', () => {
  assert.deepEqual(
    parseCoordsFromGoogleMapsUrl('https://www.google.com/maps/place/Gandikota/@14.8154,78.2856,15z'),
    { latitude: 14.8154, longitude: 78.2856 },
  );
  assert.deepEqual(
    parseCoordsFromGoogleMapsUrl('https://maps.google.com/?q=16.2564,80.2647'),
    { latitude: 16.2564, longitude: 80.2647 },
  );
  assert.deepEqual(
    parseCoordsFromGoogleMapsUrl('https://www.google.com/maps/place/X/data=!3d17.385!4d78.4867'),
    { latitude: 17.385, longitude: 78.4867 },
  );
  assert.equal(parseCoordsFromGoogleMapsUrl('https://maps.google.com/?q=200,78.4867'), null);
  assert.equal(parseCoordsFromGoogleMapsUrl('not a link'), null);
});

test('extractPlaceNameFromGoogleMapsUrl and inferCategoryFromPlaceText parse map links accurately', () => {
  assert.equal(
    extractPlaceNameFromGoogleMapsUrl('https://www.google.com/maps/place/Lepakshi+Veerabhadra+Temple/@13.8031,77.6097,17z'),
    'Lepakshi Veerabhadra Temple',
  );
  assert.equal(
    extractPlaceNameFromGoogleMapsUrl('https://maps.google.com/?q=Gandikota+Fort,+Andhra+Pradesh'),
    'Gandikota Fort',
  );
  assert.equal(extractPlaceNameFromGoogleMapsUrl('https://maps.google.com/?q=16.2564,80.2647'), '');
  assert.equal(inferCategoryFromPlaceText('Lepakshi Veerabhadra Temple'), 'temples-spiritual');
  assert.equal(inferCategoryFromPlaceText('Gandikota Fort'), 'forts-palaces');
  assert.equal(inferCategoryFromPlaceText('Bogatha Waterfall'), 'waterfalls');
  assert.equal(inferCategoryFromPlaceText('Radhanagar Beach'), 'beaches-islands');
});

test('formatWhatsAppSuggestionMessage formats clean plain-text alert with attractions and safe map link', () => {
  const msg = formatWhatsAppSuggestionMessage({
    suggestionId: 'TM-SUG-20261225-AB12CD',
    placeName: 'Kondaveedu Fort',
    category: 'forts-palaces',
    city: 'Palnadu',
    state: 'Andhra Pradesh',
    country: 'India',
    latitude: 16.2564,
    longitude: 80.2647,
    description: 'Historic hilltop fort with scenic trek.',
    attractionNames: ['Ghat Road Viewpoint', 'Katha Vedika Ruins'],
    mapLink: 'javascript:alert(1)',
  });
  assert.match(msg, /New Place Added on TravelMate AI/);
  assert.match(msg, /Place: Kondaveedu Fort/);
  assert.match(msg, /Key Attractions \(2\): Ghat Road Viewpoint, Katha Vedika Ruins/);
  assert.match(msg, /https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=16\.2564,80\.2647/);
  assert.doesNotMatch(msg, /javascript:/);
});

