import { OperationType, reportSupabaseError, supabase } from '../../lib/supabase';
import {
  attractionWriteSchema,
  clampStr,
  imageBackupWriteSchema,
  LIMITS,
  sanitizeFirestoreId,
} from '../../lib/firestoreValidation';
import type { Attraction, Destination, DestinationCategoryId, ImageBackupRecord, LocalizedPlaceText } from '../../types/domain';
import { sortAttractionsByOrder, type GeocodedAttractionCoord } from './attractionsLogic';

function mapRowToAttraction(data: Record<string, unknown>): Attraction {
  return {
    id: String(data.id ?? ''),
    parentDestinationId: String(data.parent_destination_id ?? ''),
    name: String(data.name ?? ''),
    category: (typeof data.category === 'string' ? data.category : 'attractions') as DestinationCategoryId,
    shortDescription: String(data.short_description ?? ''),
    description: String(data.description ?? ''),
    country: String(data.country ?? 'India'),
    state: String(data.state ?? ''),
    district: typeof data.district === 'string' && data.district ? data.district : undefined,
    city: String(data.city ?? ''),
    locationName: String(data.location_name ?? ''),
    latitude: typeof data.latitude === 'number' ? data.latitude : 0,
    longitude: typeof data.longitude === 'number' ? data.longitude : 0,
    placeId: typeof data.place_id === 'string' && data.place_id ? data.place_id : undefined,
    imageUrl: typeof data.image_url === 'string' && data.image_url.length > 0 ? data.image_url : undefined,
    galleryUrls: Array.isArray(data.gallery_urls)
      ? data.gallery_urls.filter((u): u is string => typeof u === 'string')
      : [],
    bestVisitingTime:
      typeof data.best_visiting_time === 'string' && data.best_visiting_time
        ? data.best_visiting_time
        : undefined,
    entryFeeNote:
      typeof data.entry_fee_note === 'string' && data.entry_fee_note ? data.entry_fee_note : undefined,
    visitingNote:
      typeof data.visiting_note === 'string' && data.visiting_note ? data.visiting_note : undefined,
    displayOrder: typeof data.display_order === 'number' ? data.display_order : 0,
    status: data.status === 'draft' ? 'draft' : 'published',
    translations:
      data.translations && typeof data.translations === 'object'
        ? (data.translations as Record<string, LocalizedPlaceText>)
        : undefined,
    createdAt: typeof data.created_at === 'string' ? data.created_at : undefined,
    updatedAt: typeof data.updated_at === 'string' ? data.updated_at : undefined,
    createdBy: typeof data.created_by === 'string' && data.created_by ? data.created_by : undefined,
    updatedBy: typeof data.updated_by === 'string' && data.updated_by ? data.updated_by : undefined,
  };
}

function mapRowToBackup(data: Record<string, unknown>): ImageBackupRecord {
  return {
    id: String(data.id ?? ''),
    entityType: data.entity_type === 'attraction' ? 'attraction' : 'destination',
    entityId: String(data.entity_id ?? ''),
    entityName: String(data.entity_name ?? ''),
    originalUrl: String(data.original_url ?? ''),
    backupUrl: String(data.backup_url ?? ''),
    attribution: String(data.attribution ?? ''),
    license: String(data.license ?? ''),
    backupStatus:
      data.backup_status === 'backed_up' ||
      data.backup_status === 'pending' ||
      data.backup_status === 'external' ||
      data.backup_status === 'missing' ||
      data.backup_status === 'broken'
        ? data.backup_status
        : 'pending',
    notes: String(data.notes ?? ''),
    updatedBy: String(data.updated_by ?? ''),
    updatedAt: typeof data.updated_at === 'string' ? data.updated_at : new Date().toISOString(),
  };
}

export async function fetchPublishedAttractionsForDestination(
  parentDestinationId: string,
): Promise<Attraction[]> {
  if (!supabase) return [];
  const safeParentId = sanitizeFirestoreId(parentDestinationId);
  const { data, error } = await supabase
    .from('attractions')
    .select('*')
    .eq('parent_destination_id', safeParentId)
    .eq('status', 'published')
    .limit(100);
  if (error || !data) {
    if (error) reportSupabaseError(error, OperationType.LIST, 'attractions');
    return [];
  }
  return sortAttractionsByOrder((data as Record<string, unknown>[]).map(mapRowToAttraction));
}

export async function fetchAllAttractionsAdmin(parentDestinationId?: string): Promise<Attraction[]> {
  if (!supabase) return [];
  let req = supabase.from('attractions').select('*').limit(100);
  if (parentDestinationId) {
    req = req.eq('parent_destination_id', sanitizeFirestoreId(parentDestinationId));
  }
  const { data, error } = await req;
  if (error || !data) {
    if (error) reportSupabaseError(error, OperationType.LIST, 'attractions');
    return [];
  }
  return sortAttractionsByOrder((data as Record<string, unknown>[]).map(mapRowToAttraction));
}

export async function saveAttractionAdmin(
  attraction: Attraction,
  adminUid: string,
  isNew: boolean,
): Promise<{ ok: boolean; error?: string; saved?: Attraction }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  const safeId = sanitizeFirestoreId(attraction.id);
  const safeParentId = sanitizeFirestoreId(attraction.parentDestinationId);

  const cleanPayload = {
    id: safeId,
    parentDestinationId: safeParentId,
    name: clampStr(attraction.name, 140),
    category: clampStr(attraction.category, 50),
    shortDescription: clampStr(attraction.shortDescription || attraction.name, LIMITS.shortDescMax),
    description: clampStr(attraction.description, 3000),
    country: clampStr(attraction.country || 'India', 80),
    state: clampStr(attraction.state || 'Unknown', 80),
    ...(attraction.district !== undefined ? { district: clampStr(attraction.district, 80) } : {}),
    city: clampStr(attraction.city || attraction.locationName || 'Unknown', 80),
    locationName: clampStr(attraction.locationName || attraction.city || attraction.name, 200),
    latitude: Number(attraction.latitude),
    longitude: Number(attraction.longitude),
    ...(attraction.placeId ? { placeId: clampStr(attraction.placeId, 200) } : {}),
    ...(attraction.imageUrl !== undefined ? { imageUrl: clampStr(attraction.imageUrl, LIMITS.urlMax) } : {}),
    galleryUrls: (attraction.galleryUrls ?? []).slice(0, 12).map((u) => clampStr(u, LIMITS.urlMax)).filter(Boolean),
    ...(attraction.bestVisitingTime !== undefined ? { bestVisitingTime: clampStr(attraction.bestVisitingTime, 120) } : {}),
    ...(attraction.entryFeeNote !== undefined ? { entryFeeNote: clampStr(attraction.entryFeeNote, 300) } : {}),
    ...(attraction.visitingNote !== undefined ? { visitingNote: clampStr(attraction.visitingNote, 500) } : {}),
    displayOrder: Math.max(0, Math.min(1000, Math.round(attraction.displayOrder || 0))),
    status: attraction.status === 'draft' ? 'draft' : 'published',
    ...(attraction.translations && Object.keys(attraction.translations).length > 0
      ? { translations: attraction.translations }
      : {}),
    updatedBy: adminUid,
  };

  const parsed = attractionWriteSchema.safeParse(cleanPayload);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid attraction fields.' };
  }

  const d = parsed.data;
  const row: Record<string, unknown> = {
    id: safeId,
    parent_destination_id: safeParentId,
    name: d.name,
    category: d.category,
    short_description: d.shortDescription,
    description: d.description,
    country: d.country,
    state: d.state,
    district: d.district ?? '',
    city: d.city,
    location_name: d.locationName,
    latitude: d.latitude,
    longitude: d.longitude,
    place_id: d.placeId ?? '',
    image_url: d.imageUrl ?? '',
    gallery_urls: d.galleryUrls,
    best_visiting_time: d.bestVisitingTime ?? '',
    entry_fee_note: d.entryFeeNote ?? '',
    visiting_note: d.visitingNote ?? '',
    display_order: d.displayOrder,
    status: d.status,
    translations: d.translations ?? {},
    updated_by: adminUid,
  };
  if (isNew) {
    row.created_by = adminUid;
  }

  const { error } = await supabase.from('attractions').upsert(row);
  if (error) {
    return {
      ok: false,
      error: reportSupabaseError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `attractions/${safeId}`),
    };
  }
  return {
    ok: true,
    saved: {
      ...attraction,
      id: safeId,
      parentDestinationId: safeParentId,
      updatedBy: adminUid,
      updatedAt: new Date().toISOString(),
      ...(isNew ? { createdBy: adminUid, createdAt: new Date().toISOString() } : {}),
    },
  };
}

export async function deleteAttractionAdmin(attractionId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  const safeId = sanitizeFirestoreId(attractionId);
  const { error } = await supabase.from('attractions').delete().eq('id', safeId);
  if (error) {
    return { ok: false, error: reportSupabaseError(error, OperationType.DELETE, `attractions/${safeId}`) };
  }
  return { ok: true };
}

export async function persistAttractionOrdersAdmin(
  ordered: Attraction[],
  adminUid: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || ordered.length === 0) return { ok: true };
  try {
    await Promise.all(
      ordered.map(async (item, idx) => {
        const { error } = await supabase!
          .from('attractions')
          .update({ display_order: idx, updated_by: adminUid })
          .eq('id', sanitizeFirestoreId(item.id));
        if (error) throw error;
      }),
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, error: reportSupabaseError(err, OperationType.UPDATE, 'attractions/batch-reorder') };
  }
}

export async function cascadeDeleteOrDetachAttractions(
  ids: string[],
  mode: 'cascade' | 'detach',
  adminUid: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || ids.length === 0) return { ok: true };
  const safeIds = ids.map((id) => sanitizeFirestoreId(id));
  const { error } =
    mode === 'cascade'
      ? await supabase.from('attractions').delete().in('id', safeIds)
      : await supabase
          .from('attractions')
          .update({ parent_destination_id: 'unassigned', status: 'draft', updated_by: adminUid })
          .in('id', safeIds);
  if (error) {
    return { ok: false, error: reportSupabaseError(error, OperationType.WRITE, 'attractions/delete-parent-cleanup') };
  }
  return { ok: true };
}

export async function fetchImageBackupsAdmin(): Promise<ImageBackupRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('image_backups').select('*').limit(100);
  if (error || !data) {
    if (error) reportSupabaseError(error, OperationType.LIST, 'image_backups');
    return [];
  }
  return (data as Record<string, unknown>[]).map(mapRowToBackup);
}

export async function saveImageBackupAdmin(
  record: Omit<ImageBackupRecord, 'updatedAt'>,
  adminUid: string,
): Promise<{ ok: boolean; error?: string; saved?: ImageBackupRecord }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured.' };
  const safeId = sanitizeFirestoreId(record.id);
  const parsed = imageBackupWriteSchema.safeParse({
    id: safeId,
    entityType: record.entityType,
    entityId: sanitizeFirestoreId(record.entityId),
    entityName: clampStr(record.entityName, 140),
    originalUrl: clampStr(record.originalUrl, LIMITS.urlMax),
    backupUrl: clampStr(record.backupUrl, LIMITS.urlMax),
    attribution: clampStr(record.attribution, 200),
    license: clampStr(record.license, 120),
    backupStatus: record.backupStatus,
    notes: clampStr(record.notes, 400),
    updatedBy: adminUid,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid backup record.' };
  }

  const d = parsed.data;
  const { error } = await supabase.from('image_backups').upsert({
    id: safeId,
    entity_type: d.entityType,
    entity_id: d.entityId,
    entity_name: d.entityName,
    original_url: d.originalUrl,
    backup_url: d.backupUrl,
    attribution: d.attribution,
    license: d.license,
    backup_status: d.backupStatus,
    notes: d.notes,
    updated_by: adminUid,
  });
  if (error) {
    return { ok: false, error: reportSupabaseError(error, OperationType.WRITE, `image_backups/${safeId}`) };
  }
  return {
    ok: true,
    saved: {
      ...d,
      updatedAt: new Date().toISOString(),
    },
  };
}

const ATTR_GEO_CACHE_PREFIX = 'tm_attr_geo_v2_';

function readCachedAttractionCoords(destinationId: string): Record<string, GeocodedAttractionCoord | null> {
  try {
    const raw = localStorage.getItem(`${ATTR_GEO_CACHE_PREFIX}${destinationId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, GeocodedAttractionCoord | null>;
  } catch {
    return {};
  }
}

function writeCachedAttractionCoords(
  destinationId: string,
  coords: Record<string, GeocodedAttractionCoord | null>,
): void {
  try {
    localStorage.setItem(`${ATTR_GEO_CACHE_PREFIX}${destinationId}`, JSON.stringify(coords));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Resolves real OpenStreetMap coordinates for a destination's key attraction names
 * via the free backend Photon geocoder, caching results in localStorage per destination.
 * Never throws: returns any already-cached coords if offline or unavailable.
 */
export async function fetchGeocodedAttractionCoords(
  destination: Pick<Destination, 'id' | 'name' | 'city' | 'state' | 'country' | 'latitude' | 'longitude'>,
  names: string[],
): Promise<Record<string, GeocodedAttractionCoord | null>> {
  const uniqueNames = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean))).slice(0, 15);
  if (uniqueNames.length === 0) return {};

  const cached = readCachedAttractionCoords(destination.id);
  const missing = uniqueNames.filter((n) => !(n in cached));
  if (missing.length === 0) {
    return cached;
  }

  try {
    const res = await fetch('/api/geocode-attractions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destinationId: destination.id,
        lat: destination.latitude,
        lng: destination.longitude,
        city: destination.city,
        state: destination.state,
        country: destination.country || 'India',
        names: missing,
      }),
    });
    if (!res.ok) return cached;
    const data = (await res.json()) as {
      coords?: Record<string, GeocodedAttractionCoord | null>;
    };
    const merged: Record<string, GeocodedAttractionCoord | null> = { ...cached };
    for (const n of missing) {
      merged[n] = data.coords?.[n] ?? null;
    }
    writeCachedAttractionCoords(destination.id, merged);
    return merged;
  } catch {
    return cached;
  }
}
