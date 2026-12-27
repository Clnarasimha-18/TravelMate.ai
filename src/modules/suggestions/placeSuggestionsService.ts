import { OperationType, reportSupabaseError, supabase } from '../../lib/supabase';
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

function mapRowToPlaceSuggestion(data: Record<string, unknown>): PlaceSuggestion {
  const rawStatus = data.status;
  const status: PlaceSuggestionStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' || rawStatus === 'duplicate'
      ? rawStatus
      : 'pending';

  return {
    suggestionId: String(data.suggestion_id ?? ''),
    placeName: String(data.place_name ?? ''),
    category: (typeof data.category === 'string' ? data.category : 'attractions') as DestinationCategoryId,
    description: String(data.description ?? ''),
    whyAdd: String(data.why_add ?? ''),
    country: String(data.country ?? 'India'),
    state: String(data.state ?? ''),
    district: String(data.district ?? ''),
    city: String(data.city ?? ''),
    locationName: String(data.location_name ?? ''),
    latitude: typeof data.latitude === 'number' ? data.latitude : 0,
    longitude: typeof data.longitude === 'number' ? data.longitude : 0,
    mapLink: String(data.map_link ?? ''),
    submittedImageReference: String(data.submitted_image_reference ?? ''),
    optionalContactEmail: String(data.optional_contact_email ?? ''),
    suggestedAttractions: mapSuggestedAttractions(data.suggested_attractions),
    status,
    submittedAt: typeof data.submitted_at === 'string' ? data.submitted_at : new Date().toISOString(),
    reviewedAt: typeof data.reviewed_at === 'string' ? data.reviewed_at : undefined,
    reviewedBy: typeof data.reviewed_by === 'string' ? data.reviewed_by : undefined,
    adminNotes: String(data.admin_notes ?? ''),
    publishedDestinationId:
      typeof data.published_destination_id === 'string' && data.published_destination_id
        ? data.published_destination_id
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
  if (input.honeypot && input.honeypot.trim().length > 0) {
    return { ok: false, error: 'Submission could not be processed. Please try again.' };
  }
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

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

  const d = parsed.data;
  const { error } = await supabase.from('place_suggestions').insert({
    suggestion_id: suggestionId,
    place_name: d.placeName,
    category: d.category,
    description: d.description,
    why_add: d.whyAdd,
    country: d.country,
    state: d.state,
    district: d.district,
    city: d.city,
    location_name: d.locationName,
    latitude: d.latitude,
    longitude: d.longitude,
    map_link: d.mapLink,
    submitted_image_reference: d.submittedImageReference,
    optional_contact_email: d.optionalContactEmail,
    suggested_attractions: d.suggestedAttractions ?? [],
    status: 'pending',
    admin_notes: '',
  });
  if (error) {
    return {
      ok: false,
      error: reportSupabaseError(error, OperationType.CREATE, `place_suggestions/${suggestionId}`),
    };
  }
  try {
    window.localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
  } catch {
    // Ignore storage unavailability
  }
  return { ok: true, suggestionId };
}

export async function fetchPlaceSuggestionsAdmin(): Promise<PlaceSuggestion[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('place_suggestions')
    .select('*')
    .order('submitted_at', { ascending: false })
    .limit(100);
  if (error || !data) {
    if (error) throw new Error(reportSupabaseError(error, OperationType.LIST, 'place_suggestions'));
    return [];
  }
  return (data as Record<string, unknown>[]).map(mapRowToPlaceSuggestion);
}

let suggestionChannelSeq = 0;

export function subscribePlaceSuggestionsAdmin(
  onUpdate: (items: PlaceSuggestion[]) => void,
  onError?: (message: string) => void,
): () => void {
  if (!supabase) {
    onUpdate([]);
    return () => {};
  }
  let active = true;

  const refresh = async () => {
    try {
      const items = await fetchPlaceSuggestionsAdmin();
      if (active) onUpdate(items);
    } catch (err) {
      if (active && onError) {
        onError(err instanceof Error ? err.message : 'Unable to load place suggestions.');
      }
    }
  };

  void refresh();

  // Unique channel name per subscriber so Navbar badge and AdminPage can subscribe concurrently
  suggestionChannelSeq += 1;
  const channelName = `admin-place-suggestions-${suggestionChannelSeq}-${Date.now().toString(36)}`;
  let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
  try {
    channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'place_suggestions' },
        () => {
          void refresh();
        },
      )
      .subscribe();
  } catch (err) {
    console.warn('Realtime subscription warning:', err);
  }

  return () => {
    active = false;
    if (channel && supabase) {
      void supabase.removeChannel(channel);
    }
  };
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
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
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

  const d = parsed.data;
  const patch: Record<string, unknown> = {
    place_name: d.placeName,
    category: d.category,
    description: d.description,
    why_add: d.whyAdd,
    country: d.country,
    state: d.state,
    district: d.district,
    city: d.city,
    location_name: d.locationName,
    latitude: d.latitude,
    longitude: d.longitude,
    map_link: d.mapLink,
    submitted_image_reference: d.submittedImageReference,
    suggested_attractions: d.suggestedAttractions ?? [],
    status: d.status,
    reviewed_by: adminUid,
    reviewed_at: new Date().toISOString(),
    admin_notes: d.adminNotes,
  };
  if (d.publishedDestinationId !== undefined) {
    patch.published_destination_id = d.publishedDestinationId;
  }

  const { error } = await supabase
    .from('place_suggestions')
    .update(patch)
    .eq('suggestion_id', safeId);
  if (error) {
    return {
      ok: false,
      error: reportSupabaseError(error, OperationType.UPDATE, `place_suggestions/${safeId}`),
    };
  }
  return {
    ok: true,
    saved: {
      ...suggestion,
      ...d,
      category: d.category as DestinationCategoryId,
      suggestedAttractions: (d.suggestedAttractions ?? []).map((a) => ({
        ...a,
        category: a.category as DestinationCategoryId,
      })),
      reviewedAt: new Date().toISOString(),
      reviewedBy: adminUid,
    },
  };
}

export async function deletePlaceSuggestionAdmin(
  suggestionId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  const safeId = sanitizeFirestoreId(suggestionId);
  const { error } = await supabase
    .from('place_suggestions')
    .delete()
    .eq('suggestion_id', safeId);
  if (error) {
    return {
      ok: false,
      error: reportSupabaseError(error, OperationType.DELETE, `place_suggestions/${safeId}`),
    };
  }
  return { ok: true };
}
