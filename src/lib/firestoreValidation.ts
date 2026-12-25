import { z } from 'zod';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIRESTORE_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const LIMITS = {
  idMax: 128,
  displayNameMax: 80,
  cityMax: 80,
  emailMax: 200,
  urlMax: 500,
  titleMax: 140,
  notesMax: 2000,
  shortDescMax: 300,
  suggestionDescMax: 1200,
  maxCategories: 10,
  maxInterests: 12,
  maxIntermediateStops: 20,
  maxBudgetDestinations: 15,
} as const;

export const safeIdSchema = z
  .string()
  .min(1)
  .max(LIMITS.idMax)
  .regex(FIRESTORE_ID_REGEX, 'ID must contain only letters, digits, underscores, or hyphens.');

export const userProfileWriteSchema = z.object({
  ownerId: safeIdSchema,
  displayName: z.string().trim().min(1).max(LIMITS.displayNameMax),
  homeCity: z.string().trim().max(LIMITS.cityMax),
  preferredStyle: z.enum(['Balanced', 'Cultural', 'Nature', 'Relaxed']),
  role: z.enum(['user', 'admin']),
});

export const userPrivateInfoSchema = z.object({
  ownerId: safeIdSchema,
  email: z.string().trim().min(3).max(LIMITS.emailMax).regex(EMAIL_REGEX),
  photoUrl: z
    .string()
    .trim()
    .max(LIMITS.urlMax)
    .refine((v) => v.length === 0 || v.startsWith('https://'), 'Photo URL must use https://')
    .optional(),
});

export const userPreferencesWriteSchema = z.object({
  ownerId: safeIdSchema,
  preferredCategories: z.array(z.string().trim().min(1).max(50)).max(LIMITS.maxCategories),
  interests: z.array(z.string().trim().min(1).max(60)).max(LIMITS.maxInterests),
  budgetLevel: z.enum(['Budget', 'Moderate', 'Comfort', 'Luxury']),
  preferredDurationDays: z.number().int().min(1).max(30),
  preferredRegion: z.string().trim().max(60),
  travelStyle: z.enum(['Solo', 'Couple', 'Family', 'Friends', 'Student', 'Balanced']),
  personalizationEnabled: z.boolean(),
});

export const suggestionWriteSchema = z.object({
  authorId: safeIdSchema,
  name: z.string().trim().min(2).max(120),
  state: z.string().trim().min(2).max(80),
  district: z.string().trim().max(80),
  city: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(50),
  description: z.string().trim().min(10).max(LIMITS.suggestionDescMax),
  sourceNote: z.string().trim().max(300),
  status: z.enum(['pending', 'approved', 'rejected']),
});

export const safeAssetUrlSchema = z
  .string()
  .trim()
  .max(LIMITS.urlMax)
  .refine(
    (v) => v.length === 0 || v.startsWith('https://') || v.startsWith('/'),
    'URL must be empty, relative (/...), or start with https://',
  );

export const safeHttpsUrlSchema = z
  .string()
  .trim()
  .max(LIMITS.urlMax)
  .refine(
    (v) => v.length === 0 || v.startsWith('https://'),
    'Link must start with https://',
  );

export const optionalEmailSchema = z
  .string()
  .trim()
  .max(LIMITS.emailMax)
  .refine(
    (v) => v.length === 0 || EMAIL_REGEX.test(v),
    'Please enter a valid email address.',
  );

export const MAX_SUGGESTED_ATTRACTIONS = 10;

export const suggestedAttractionSchema = z.object({
  id: safeIdSchema,
  name: z.string().trim().min(2, 'Attraction name must be at least 2 characters.').max(140),
  category: z.string().trim().min(2).max(50),
  shortDescription: z.string().trim().max(LIMITS.shortDescMax),
  locationName: z.string().trim().max(200),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  bestVisitingTime: z.string().trim().max(120),
  imageUrl: safeHttpsUrlSchema,
});

export const placeSuggestionCreateSchema = z.object({
  suggestionId: safeIdSchema,
  placeName: z.string().trim().min(2, 'Place name must be at least 2 characters.').max(140),
  category: z.string().trim().min(2).max(50),
  description: z.string().trim().max(LIMITS.suggestionDescMax),
  whyAdd: z.string().trim().max(600),
  country: z.string().trim().min(2, 'Country is required.').max(80),
  state: z.string().trim().min(2, 'State or Union Territory is required.').max(80),
  district: z.string().trim().max(80),
  city: z.string().trim().min(2, 'City or district is required.').max(80),
  locationName: z.string().trim().min(2, 'Location is required.').max(200),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  mapLink: safeHttpsUrlSchema,
  submittedImageReference: safeHttpsUrlSchema,
  optionalContactEmail: optionalEmailSchema,
  suggestedAttractions: z.array(suggestedAttractionSchema).max(MAX_SUGGESTED_ATTRACTIONS).optional(),
  status: z.literal('pending'),
  adminNotes: z.string().trim().max(800),
});

export const placeSuggestionUpdateSchema = z.object({
  suggestionId: safeIdSchema,
  placeName: z.string().trim().min(2).max(140),
  category: z.string().trim().min(2).max(50),
  description: z.string().trim().max(LIMITS.suggestionDescMax),
  whyAdd: z.string().trim().max(600),
  country: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  district: z.string().trim().max(80),
  city: z.string().trim().min(2).max(80),
  locationName: z.string().trim().min(2).max(200),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  mapLink: safeHttpsUrlSchema,
  submittedImageReference: safeHttpsUrlSchema,
  optionalContactEmail: optionalEmailSchema,
  suggestedAttractions: z.array(suggestedAttractionSchema).max(MAX_SUGGESTED_ATTRACTIONS).optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'duplicate']),
  reviewedBy: safeIdSchema,
  adminNotes: z.string().trim().max(800),
  publishedDestinationId: z.string().trim().max(LIMITS.idMax).optional(),
});

export const destinationOverrideSchema = z.object({
  id: safeIdSchema,
  name: z.string().trim().min(2).max(120),
  country: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  district: z.string().trim().max(80).optional(),
  city: z.string().trim().min(2).max(80),
  region: z.string().trim().max(60).optional(),
  category: z.string().trim().min(2).max(50),
  type: z.string().trim().max(40).optional(),
  shortDescription: z.string().trim().min(1).max(LIMITS.shortDescMax),
  description: z.string().trim().max(3000).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  placeId: z.string().trim().max(200).optional(),
  bestSeason: z.string().trim().max(120).optional(),
  idealDuration: z.string().trim().max(80).optional(),
  openingNote: z.string().trim().max(400).optional(),
  entryFeeNote: z.string().trim().max(400).optional(),
  officialSourceLabel: z.string().trim().max(160).optional(),
  imageUrl: safeAssetUrlSchema.optional(),
  galleryUrls: z.array(safeAssetUrlSchema).max(12).optional(),
  travelTips: z.array(z.string().trim().max(300)).max(12).optional(),
  isFeatured: z.boolean(),
  status: z.enum(['published', 'draft']).optional(),
  translations: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  updatedBy: safeIdSchema,
});

export const attractionWriteSchema = z.object({
  id: safeIdSchema,
  parentDestinationId: safeIdSchema,
  name: z.string().trim().min(2).max(140),
  category: z.string().trim().min(2).max(50),
  shortDescription: z.string().trim().min(1).max(LIMITS.shortDescMax),
  description: z.string().trim().max(3000),
  country: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  district: z.string().trim().max(80).optional(),
  city: z.string().trim().min(1).max(80),
  locationName: z.string().trim().min(1).max(200),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  placeId: z.string().trim().max(200).optional(),
  imageUrl: safeAssetUrlSchema.optional(),
  galleryUrls: z.array(safeAssetUrlSchema).max(12),
  bestVisitingTime: z.string().trim().max(120).optional(),
  entryFeeNote: z.string().trim().max(300).optional(),
  visitingNote: z.string().trim().max(500).optional(),
  displayOrder: z.number().int().min(0).max(1000),
  status: z.enum(['published', 'draft']),
  translations: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  updatedBy: safeIdSchema,
});

export const imageBackupWriteSchema = z.object({
  id: safeIdSchema,
  entityType: z.enum(['destination', 'attraction']),
  entityId: safeIdSchema,
  entityName: z.string().trim().min(1).max(140),
  originalUrl: safeAssetUrlSchema,
  backupUrl: safeAssetUrlSchema,
  attribution: z.string().trim().max(200),
  license: z.string().trim().max(120),
  backupStatus: z.enum(['backed_up', 'pending', 'external', 'missing', 'broken']),
  notes: z.string().trim().max(400),
  updatedBy: safeIdSchema,
});

export const groupTripWriteSchema = z.object({
  organizerId: safeIdSchema,
  title: z.string().trim().min(2).max(LIMITS.titleMax),
  startingLocation: z.string().trim().max(120),
  startDate: z.string().trim().max(32),
  endDate: z.string().trim().max(32),
  status: z.enum(['Planning', 'Upcoming', 'Completed']),
  currency: z.string().trim().min(3).max(6),
});

export const groupMemberWriteSchema = z.object({
  userId: safeIdSchema,
  displayName: z.string().trim().min(1).max(LIMITS.displayNameMax),
  role: z.enum(['organizer', 'participant']),
  inviteCode: z.string().trim().max(32).optional(),
});

export const tripInviteWriteSchema = z.object({
  code: z.string().trim().min(6).max(32).regex(FIRESTORE_ID_REGEX),
  tripId: safeIdSchema,
  tripTitle: z.string().trim().min(2).max(LIMITS.titleMax),
  organizerId: safeIdSchema,
  active: z.boolean(),
});

export const joinedTripPointerSchema = z.object({
  ownerId: safeIdSchema,
  tripId: safeIdSchema,
  tripTitle: z.string().trim().min(2).max(LIMITS.titleMax),
  role: z.enum(['organizer', 'participant']),
});

export const groupExpenseWriteSchema = z.object({
  tripId: safeIdSchema,
  title: z.string().trim().min(1).max(LIMITS.titleMax),
  amount: z.number().finite().gt(0).max(10_000_000),
  currency: z.string().trim().min(3).max(6),
  category: z.enum([
    'Accommodation',
    'Food',
    'Transportation',
    'Tickets',
    'Shopping',
    'Activities',
    'Other',
  ]),
  date: z.string().trim().max(32),
  paidByUserId: safeIdSchema,
  createdBy: safeIdSchema,
  splitMode: z.enum(['equal', 'custom', 'percentage']),
  participantIds: z.array(safeIdSchema).min(1).max(50),
  customShares: z.record(z.string(), z.number().finite().min(0).max(10_000_000)).optional(),
  notes: z.string().trim().max(500),
});

export const pollOptionSchema = z.object({
  id: safeIdSchema,
  label: z.string().trim().min(1).max(120),
});

export const pollWriteSchema = z.object({
  creatorId: safeIdSchema,
  creatorName: z.string().trim().min(1).max(LIMITS.displayNameMax),
  title: z.string().trim().min(2).max(LIMITS.titleMax),
  question: z.string().trim().max(400),
  category: z.enum(['destination', 'dates', 'budget', 'activity', 'general']),
  options: z.array(pollOptionSchema).min(2).max(8),
  allowMultiple: z.boolean(),
  status: z.enum(['open', 'closed']),
});

export const pollVoteWriteSchema = z.object({
  pollId: safeIdSchema,
  voterId: safeIdSchema,
  voterName: z.string().trim().min(1).max(LIMITS.displayNameMax),
  selectedOptionIds: z.array(safeIdSchema).min(1).max(8),
});

export function clampStr(val: string | undefined | null, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').replace(/-+/g, '-').slice(0, LIMITS.idMax);
  return cleaned || `id-${Date.now()}`;
}
