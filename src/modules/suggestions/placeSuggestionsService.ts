import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, OperationType, reportFirestoreError } from '../../lib/firebase';
import {
  clampStr,
  MAX_SUGGESTED_ATTRACTIONS,
  placeSuggestionCreateSchema,
  placeSuggestionUpdateSchema,
  sanitizeFirestoreId,
} from '../../lib/firestoreValidation';
import type {
  DestinationCategoryId,
  PlaceSuggestion,
  PlaceSuggestionStatus,
  SuggestedAttraction,
} from '../../types/domain';
import { generateSuggestionRefId, SUGGESTION_COOLDOWN_MS } from './placeSuggestionsLogic';

const COOLDOWN_KEY = 'tm_last_place_suggestion_at';

function tsToIso(val: unknown): string {
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function mapSuggestedAttractions(raw: unknown): SuggestedAttraction[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .slice(0, MAX_SUGGESTED_ATTRACTIONS)
    .map((entry, idx) => ({
      id: typeof entry.id === 'string' && entry.id ? sanitizeFirestoreId(entry.id) : `attr-${idx + 1}`,
      name: String(entry.name ?? ''),
      category: (typeof entry.category === 'string' ? entry.category : 'attractions') as DestinationCategoryId,
      shortDescription: String(entry.shortDescription ?? ''),
      locationName: String(entry.locationName ?? ''),
      latitude: typeof entry.latitude === 'number' ? entry.latitude : 0,
      longitude: typeof entry.longitude === 'number' ? entry.longitude : 0,
      bestVisitingTime: String(entry.bestVisitingTime ?? ''),
      imageUrl: String(entry.imageUrl ?? ''),
    }));
}

function cleanSuggestedAttractionsInput(items: SuggestedAttraction[] | undefined): SuggestedAttraction[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item.name.trim().length > 0)
    .slice(0, MAX_SUGGESTED_ATTRACTIONS)
    .map((item, idx) => ({
      id: sanitizeFirestoreId(item.id || `attr-${idx + 1}`),
      name: clampStr(item.name, 140),
      category: clampStr(item.category, 50) as DestinationCategoryId,
      shortDescription: clampStr(item.shortDescription, 300),
      locationName: clampStr(item.locationName, 200),
      latitude: Number(item.latitude),
      longitude: Number(item.longitude),
      bestVisitingTime: clampStr(item.bestVisitingTime, 120),
      imageUrl: clampStr(item.imageUrl, 500),
    }));
}

function mapDocToPlaceSuggestion(id: string, data: Record<string, unknown>): PlaceSuggestion {
  const rawStatus = data.status;
  const status: PlaceSuggestionStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' || rawStatus === 'duplicate'
      ? rawStatus
      : 'pending';

  return {
    suggestionId: typeof data.suggestionId === 'string' && data.suggestionId ? data.suggestionId : id,
    placeName: String(data.placeName ?? ''),
    category: (typeof data.category === 'string' ? data.category : 'attractions') as DestinationCategoryId,
    description: String(data.description ?? ''),
    whyAdd: String(data.whyAdd ?? ''),
    country: String(data.country ?? 'India'),
    state: String(data.state ?? ''),
    district: String(data.district ?? ''),
    city: String(data.city ?? ''),
    locationName: String(data.locationName ?? ''),
    latitude: typeof data.latitude === 'number' ? data.latitude : 0,
    longitude: typeof data.longitude === 'number' ? data.longitude : 0,
    mapLink: String(data.mapLink ?? ''),
    submittedImageReference: String(data.submittedImageReference ?? ''),
    optionalContactEmail: String(data.optionalContactEmail ?? ''),
    suggestedAttractions: mapSuggestedAttractions(data.suggestedAttractions),
    status,
    submittedAt: tsToIso(data.submittedAt),
    reviewedAt: data.reviewedAt ? tsToIso(data.reviewedAt) : undefined,
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
    adminNotes: String(data.adminNotes ?? ''),
    publishedDestinationId:
      typeof data.publishedDestinationId === 'string' && data.publishedDestinationId
        ? data.publishedDestinationId
        : undefined,
  };
}

export interface SubmitPlaceSuggestionInput {
  placeName: string;
  category: DestinationCategoryId;
  description?: string;
  whyAdd?: string;
  country: string;
  state: string;
  district?: string;
  city: string;
  locationName: string;
  latitude: number;
  longitude: number;
  mapLink?: string;
  submittedImageReference?: string;
  optionalContactEmail?: string;
  suggestedAttractions?: SuggestedAttraction[];
  honeypot?: string;
}

export async function submitPlaceSuggestion(
  input: SubmitPlaceSuggestionInput,
): Promise<{ ok: boolean; suggestionId?: string; error?: string }> {
  // Basic bot trap: silently reject filled hidden honeypot field
  if (input.honeypot && input.honeypot.trim().length > 0) {
    return { ok: false, error: 'Submission could not be processed. Please try again.' };
  }

  // Client-side anti-spam cooldown
  try {
    const lastTs = Number(window.localStorage.getItem(COOLDOWN_KEY) ?? '0');
    if (Number.isFinite(lastTs) && lastTs > 0 && Date.now() - lastTs < SUGGESTION_COOLDOWN_MS) {
      return {
        ok: false,
        error: 'Please wait a few seconds before submitting another place suggestion.',
      };
    }
  } catch {
    // Ignore storage unavailability
  }

  const suggestionId = generateSuggestionRefId();
  const payload = {
    suggestionId,
    placeName: clampStr(input.placeName, 140),
    category: clampStr(input.category, 50),
    description: clampStr(input.description, 1200),
    whyAdd: clampStr(input.whyAdd, 600),
    country: clampStr(input.country, 80),
    state: clampStr(input.state, 80),
    district: clampStr(input.district, 80),
    city: clampStr(input.city, 80),
    locationName: clampStr(input.locationName, 200),
    latitude: Number(input.latitude),
    longitude: Number(input.longitude),
    mapLink: clampStr(input.mapLink, 500),
    submittedImageReference: clampStr(input.submittedImageReference, 500),
    optionalContactEmail: clampStr(input.optionalContactEmail, 200),
    suggestedAttractions: cleanSuggestedAttractionsInput(input.suggestedAttractions),
    status: 'pending' as const,
    adminNotes: '',
  };

  const parsed = placeSuggestionCreateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Please check the required fields.' };
  }

  try {
    await setDoc(doc(db, 'placeSuggestions', suggestionId), {
      ...parsed.data,
      submittedAt: serverTimestamp(),
    });
    try {
      window.localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
    } catch {
      // Ignore storage unavailability
    }
    return { ok: true, suggestionId };
  } catch (err) {
    return {
      ok: false,
      error: reportFirestoreError(err, OperationType.CREATE, `placeSuggestions/${suggestionId}`),
    };
  }
}

export async function fetchPlaceSuggestionsAdmin(): Promise<PlaceSuggestion[]> {
  const q = query(
    collection(db, 'placeSuggestions'),
    orderBy('submittedAt', 'desc'),
    limit(100),
  );
  const snap = await getDocs(q);
  const items: PlaceSuggestion[] = [];
  snap.forEach((docSnap) => {
    items.push(mapDocToPlaceSuggestion(docSnap.id, docSnap.data()));
  });
  return items;
}

/**
 * Subscribes verified administrators to live community place suggestion updates
 * (bounded to 100 latest documents to match Firestore rules and quota limits).
 */
export function subscribePlaceSuggestionsAdmin(
  onUpdate: (items: PlaceSuggestion[]) => void,
  onError?: (message: string) => void,
): () => void {
  const q = query(
    collection(db, 'placeSuggestions'),
    orderBy('submittedAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: PlaceSuggestion[] = [];
      snap.forEach((docSnap) => {
        items.push(mapDocToPlaceSuggestion(docSnap.id, docSnap.data()));
      });
      onUpdate(items);
    },
    (err) => {
      const msg = reportFirestoreError(err, OperationType.LIST, 'placeSuggestions');
      if (onError) onError(msg);
    },
  );
}

export async function reviewPlaceSuggestionAdmin(
  suggestion: PlaceSuggestion,
  updates: {
    status: PlaceSuggestionStatus;
    adminNotes?: string;
    publishedDestinationId?: string;
    placeName?: string;
    category?: DestinationCategoryId;
    description?: string;
    whyAdd?: string;
    country?: string;
    state?: string;
    district?: string;
    city?: string;
    locationName?: string;
    latitude?: number;
    longitude?: number;
    mapLink?: string;
    submittedImageReference?: string;
    suggestedAttractions?: SuggestedAttraction[];
  },
  adminUid: string,
): Promise<{ ok: boolean; error?: string; saved?: PlaceSuggestion }> {
  const safeId = sanitizeFirestoreId(suggestion.suggestionId);

  const merged = {
    suggestionId: safeId,
    placeName: clampStr(updates.placeName ?? suggestion.placeName, 140),
    category: clampStr(updates.category ?? suggestion.category, 50),
    description: clampStr(updates.description ?? suggestion.description, 1200),
    whyAdd: clampStr(updates.whyAdd ?? suggestion.whyAdd, 600),
    country: clampStr(updates.country ?? suggestion.country, 80),
    state: clampStr(updates.state ?? suggestion.state, 80),
    district: clampStr(updates.district ?? suggestion.district, 80),
    city: clampStr(updates.city ?? suggestion.city, 80),
    locationName: clampStr(updates.locationName ?? suggestion.locationName, 200),
    latitude: Number(updates.latitude ?? suggestion.latitude),
    longitude: Number(updates.longitude ?? suggestion.longitude),
    mapLink: clampStr(updates.mapLink ?? suggestion.mapLink, 500),
    submittedImageReference: clampStr(
      updates.submittedImageReference ?? suggestion.submittedImageReference,
      500,
    ),
    optionalContactEmail: clampStr(suggestion.optionalContactEmail, 200),
    suggestedAttractions: cleanSuggestedAttractionsInput(
      updates.suggestedAttractions ?? suggestion.suggestedAttractions,
    ),
    status: updates.status,
    reviewedBy: adminUid,
    adminNotes: clampStr(updates.adminNotes ?? suggestion.adminNotes, 800),
    ...(updates.publishedDestinationId !== undefined
      ? { publishedDestinationId: clampStr(updates.publishedDestinationId, 128) }
      : suggestion.publishedDestinationId
        ? { publishedDestinationId: clampStr(suggestion.publishedDestinationId, 128) }
        : {}),
  };

  const parsed = placeSuggestionUpdateSchema.safeParse(merged);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid suggestion update.' };
  }

  try {
    const patch: Record<string, unknown> = {
      placeName: parsed.data.placeName,
      category: parsed.data.category,
      description: parsed.data.description,
      whyAdd: parsed.data.whyAdd,
      country: parsed.data.country,
      state: parsed.data.state,
      district: parsed.data.district,
      city: parsed.data.city,
      locationName: parsed.data.locationName,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
      mapLink: parsed.data.mapLink,
      submittedImageReference: parsed.data.submittedImageReference,
      suggestedAttractions: parsed.data.suggestedAttractions ?? [],
      status: parsed.data.status,
      reviewedBy: adminUid,
      reviewedAt: serverTimestamp(),
      adminNotes: parsed.data.adminNotes,
    };
    if (parsed.data.publishedDestinationId !== undefined) {
      patch.publishedDestinationId = parsed.data.publishedDestinationId;
    }

    await updateDoc(doc(db, 'placeSuggestions', safeId), patch);
    return {
      ok: true,
      saved: {
        ...suggestion,
        ...parsed.data,
        category: parsed.data.category as DestinationCategoryId,
        suggestedAttractions: (parsed.data.suggestedAttractions ?? []).map((a) => ({
          ...a,
          category: a.category as DestinationCategoryId,
        })),
        reviewedAt: new Date().toISOString(),
        reviewedBy: adminUid,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: reportFirestoreError(err, OperationType.UPDATE, `placeSuggestions/${safeId}`),
    };
  }
}

export async function deletePlaceSuggestionAdmin(
  suggestionId: string,
): Promise<{ ok: boolean; error?: string }> {
  const safeId = sanitizeFirestoreId(suggestionId);
  try {
    await deleteDoc(doc(db, 'placeSuggestions', safeId));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: reportFirestoreError(err, OperationType.DELETE, `placeSuggestions/${safeId}`),
    };
  }
}
