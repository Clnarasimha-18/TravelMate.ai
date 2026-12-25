import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  destinationOverrideSchema,
  safeIdSchema,
  suggestionWriteSchema,
  userPreferencesWriteSchema,
  userPrivateInfoSchema,
  userProfileWriteSchema,
} from './src/lib/firestoreValidation';

const rulesText = fs.readFileSync('firestore.rules', 'utf8');

// Helper mirroring firestore.rules Phase 1 policy checks for Dirty Dozen TDD
function canCreateUserProfile(
  auth: { uid: string; emailVerified: boolean } | null,
  docId: string,
  payload: Record<string, unknown>,
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (!safeIdSchema.safeParse(docId).success) return false;
  const parsed = userProfileWriteSchema.safeParse(payload);
  if (!parsed.success) return false;
  const allowedKeys = new Set(['ownerId', 'displayName', 'homeCity', 'preferredStyle', 'role', 'createdAt', 'updatedAt']);
  if (Object.keys(payload).some((k) => !allowedKeys.has(k))) return false;
  return parsed.data.ownerId === auth.uid && parsed.data.ownerId === docId && parsed.data.role === 'user';
}

function isAdminAuth(auth: { uid: string; email: string; emailVerified: boolean } | null): boolean {
  return Boolean(auth && auth.emailVerified && auth.email === 'clnarasimha08@gmail.com');
}

function canReadPrivateInfo(
  auth: { uid: string; email: string; emailVerified: boolean } | null,
  ownerId: string,
): boolean {
  if (!auth) return false;
  return auth.uid === ownerId || isAdminAuth(auth);
}

test('firestore.rules enforces default-deny, RBAC, PII isolation, and strict verification', () => {
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /request\.auth\.token\.email == 'clnarasimha08@gmail\.com'/);
  assert.match(rulesText, /match \/private\/\{docId\}/);
  assert.match(rulesText, /incoming\(\)\.role == 'user'/);
  assert.match(rulesText, /incoming\(\)\.status == 'pending'/);
  assert.match(rulesText, /request\.query\.limit != null && request\.query\.limit <= 100/);
  assert.match(rulesText, /existsAfter\(/);
});

test('Dirty Dozen #1 & #2: blocks self-assigned admin role and unverified writes', () => {
  assert.equal(
    canCreateUserProfile(
      { uid: 'u1', emailVerified: true },
      'u1',
      { ownerId: 'u1', displayName: 'Test', homeCity: 'Hyderabad', preferredStyle: 'Balanced', role: 'admin', createdAt: 'now', updatedAt: 'now' },
    ),
    false,
  );
  assert.equal(
    canCreateUserProfile(
      { uid: 'u1', emailVerified: false },
      'u1',
      { ownerId: 'u1', displayName: 'Test', homeCity: 'Hyderabad', preferredStyle: 'Balanced', role: 'user', createdAt: 'now', updatedAt: 'now' },
    ),
    false,
  );
});

test('Dirty Dozen #3: blocks spoofed admin email when email_verified is false', () => {
  assert.equal(
    isAdminAuth({ uid: 'spoof', email: 'clnarasimha08@gmail.com', emailVerified: false }),
    false,
  );
  assert.equal(
    isAdminAuth({ uid: 'real-admin', email: 'clnarasimha08@gmail.com', emailVerified: true }),
    true,
  );
});

test('Dirty Dozen #4: blocks cross-user PII snooping', () => {
  assert.equal(canReadPrivateInfo({ uid: 'u1', email: 'u1@example.com', emailVerified: true }, 'u2'), false);
  assert.equal(canReadPrivateInfo({ uid: 'u2', email: 'u2@example.com', emailVerified: true }, 'u2'), true);
  assert.equal(canReadPrivateInfo({ uid: 'admin', email: 'clnarasimha08@gmail.com', emailVerified: true }, 'u2'), true);
});

test('Dirty Dozen #5, #8, #9: blocks shadow fields, ID poisoning, and value poisoning', () => {
  assert.equal(
    canCreateUserProfile(
      { uid: 'u1', emailVerified: true },
      'u1',
      { ownerId: 'u1', displayName: 'Test', homeCity: 'Hyd', preferredStyle: 'Balanced', role: 'user', isVerified: true, createdAt: 'now', updatedAt: 'now' },
    ),
    false,
  );
  assert.equal(safeIdSchema.safeParse('a'.repeat(150)).success, false);
  assert.equal(safeIdSchema.safeParse('bad/id with spaces').success, false);
  assert.equal(
    userProfileWriteSchema.safeParse({
      ownerId: 'u1',
      displayName: 'x'.repeat(200),
      homeCity: 'Hyd',
      preferredStyle: 'Balanced',
      role: 'user',
    }).success,
    false,
  );
});

test('Validates preferences, private info, suggestions, and destination overrides', () => {
  assert.equal(
    userPrivateInfoSchema.safeParse({ ownerId: 'u1', email: 'u1@example.com', photoUrl: 'javascript:alert(1)' }).success,
    false,
  );
  assert.equal(
    userPrivateInfoSchema.safeParse({ ownerId: 'u1', email: 'u1@example.com', photoUrl: 'https://lh3.googleusercontent.com/a/test' }).success,
    true,
  );
  assert.equal(
    userPreferencesWriteSchema.safeParse({
      ownerId: 'u1',
      preferredCategories: ['temples-spiritual', 'hill-stations'],
      interests: ['Temples', 'Photography'],
      budgetLevel: 'Moderate',
      preferredDurationDays: 3,
      preferredRegion: 'South India',
      travelStyle: 'Family',
      personalizationEnabled: true,
    }).success,
    true,
  );
  assert.equal(
    suggestionWriteSchema.safeParse({
      authorId: 'u1',
      name: 'Lepakshi Temple',
      state: 'Andhra Pradesh',
      district: 'Sri Sathya Sai',
      city: 'Lepakshi',
      category: 'temples-spiritual',
      description: 'Vijayanagara-era temple noted for its hanging pillar and frescoes.',
      sourceNote: 'AP Tourism',
      status: 'pending',
    }).success,
    true,
  );
  assert.equal(
    destinationOverrideSchema.safeParse({
      id: 'taj-mahal',
      name: 'Taj Mahal',
      country: 'India',
      state: 'Uttar Pradesh',
      city: 'Agra',
      category: 'historical-monuments',
      shortDescription: 'White Makrana marble mausoleum in Agra.',
      isFeatured: true,
      updatedBy: 'admin1',
    }).success,
    true,
  );
});

import {
  groupExpenseWriteSchema,
  groupTripWriteSchema,
  pollVoteWriteSchema,
  pollWriteSchema,
  tripInviteWriteSchema,
} from './src/lib/firestoreValidation';

function canCastPollVote(
  auth: { uid: string; emailVerified: boolean } | null,
  pollStatus: 'open' | 'closed',
  voterId: string,
  payload: Record<string, unknown>,
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (pollStatus !== 'open') return false;
  if (auth.uid !== voterId) return false;
  const parsed = pollVoteWriteSchema.safeParse(payload);
  return parsed.success && parsed.data.voterId === auth.uid;
}

function canReadTripExpense(
  auth: { uid: string; email: string; emailVerified: boolean } | null,
  organizerId: string,
  memberIds: string[],
): boolean {
  if (!auth) return false;
  return auth.uid === organizerId || memberIds.includes(auth.uid) || isAdminAuth(auth);
}

test('Phase 5 firestore.rules covers joinedTrips, tripInvites, expenses, polls, and votes', () => {
  assert.match(rulesText, /match \/joinedTrips\/\{tripId\}/);
  assert.match(rulesText, /match \/expenses\/\{expenseId\}/);
  assert.match(rulesText, /match \/tripInvites\/\{inviteCode\}/);
  assert.match(rulesText, /match \/polls\/\{pollId\}/);
  assert.match(rulesText, /match \/votes\/\{voterId\}/);
  assert.match(rulesText, /data\.status == 'open'/);
  assert.match(rulesText, /isValidGroupExpense/);
  assert.match(rulesText, /isValidPoll/);
  assert.match(rulesText, /isValidPollVote/);
  assert.match(rulesText, /match \/tripInvites\/\{inviteCode\}[\s\S]*allow list: if isSignedIn\(\) && \(existing\(\)\.organizerId == request\.auth\.uid \|\| isAdmin\(\)\);/);
});

test('Phase 5 permissions: blocks non-members from group expenses and rejects invalid expense payloads', () => {
  assert.equal(
    canReadTripExpense({ uid: 'outsider', email: 'x@example.com', emailVerified: true }, 'org1', ['m1', 'm2']),
    false,
  );
  assert.equal(
    canReadTripExpense({ uid: 'm1', email: 'm1@example.com', emailVerified: true }, 'org1', ['m1', 'm2']),
    true,
  );
  assert.equal(
    groupExpenseWriteSchema.safeParse({
      tripId: 'trip-1',
      title: 'Zero amount spoof',
      amount: -50,
      currency: 'INR',
      category: 'Food',
      date: '2026-12-24',
      paidByUserId: 'm1',
      createdBy: 'm1',
      splitMode: 'equal',
      participantIds: ['m1'],
      notes: '',
    }).success,
    false,
  );
  assert.equal(
    groupExpenseWriteSchema.safeParse({
      tripId: 'trip-1',
      title: 'Homestay booking',
      amount: 6400,
      currency: 'INR',
      category: 'Accommodation',
      date: '2026-12-24',
      paidByUserId: 'org1',
      createdBy: 'org1',
      splitMode: 'equal',
      participantIds: ['org1', 'm1', 'm2'],
      notes: '2 nights near Araku',
    }).success,
    true,
  );
  assert.equal(
    groupTripWriteSchema.safeParse({
      organizerId: 'org1',
      title: 'Araku Weekend',
      startingLocation: 'Visakhapatnam',
      startDate: '2027-01-10',
      endDate: '2027-01-12',
      status: 'Planning',
      currency: 'INR',
    }).success,
    true,
  );
  assert.equal(
    tripInviteWriteSchema.safeParse({
      code: 'ARAKU27',
      tripId: 'trip-1',
      tripTitle: 'Araku Weekend',
      organizerId: 'org1',
      active: true,
    }).success,
    true,
  );
});

test('Phase 5 permissions: blocks spoofed votes, unverified votes, and voting on closed polls', () => {
  const validVote = {
    pollId: 'poll-1',
    voterId: 'u1',
    voterName: 'Ananya',
    selectedOptionIds: ['opt-1'],
  };
  assert.equal(canCastPollVote({ uid: 'u1', emailVerified: true }, 'open', 'u1', validVote), true);
  assert.equal(canCastPollVote({ uid: 'u2', emailVerified: true }, 'open', 'u1', validVote), false);
  assert.equal(canCastPollVote({ uid: 'u1', emailVerified: false }, 'open', 'u1', validVote), false);
  assert.equal(canCastPollVote({ uid: 'u1', emailVerified: true }, 'closed', 'u1', validVote), false);
  assert.equal(
    pollWriteSchema.safeParse({
      creatorId: 'u1',
      creatorName: 'Ananya',
      title: 'Where next?',
      question: 'Pick one spot for January long weekend.',
      category: 'destination',
      options: [{ id: 'opt-1', label: 'Hampi' }], // only 1 option — invalid!
      allowMultiple: false,
      status: 'open',
    }).success,
    false,
  );
});
