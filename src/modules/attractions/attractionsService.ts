import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, OperationType, reportFirestoreError } from '../../lib/firebase';
import {
  attractionWriteSchema,
  clampStr,
  imageBackupWriteSchema,
  LIMITS,
  sanitizeFirestoreId,
} from '../../lib/firestoreValidation';
import type { Attraction, DestinationCategoryId, ImageBackupRecord, LocalizedPlaceText } from '../../types/domain';
import { sortAttractionsByOrder } from './attractionsLogic';

function tsToIso(val: unknown): string | undefined {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

function mapDocToAttraction(id: string, data: Record<string, unknown>): Attraction {
  return {
    id,
    parentDestinationId: String(data.parentDestinationId ?? ''),
    name: String(data.name ?? ''),
    category: (typeof data.category === 'string' ? data.category : 'attractions') as DestinationCategoryId,
    shortDescription: String(data.shortDescription ?? ''),
    description: String(data.description ?? ''),
    country: String(data.country ?? 'India'),
    state: String(data.state ?? ''),
    district: typeof data.district === 'string' ? data.district : undefined,
    city: String(data.city ?? ''),
    locationName: String(data.locationName ?? ''),
    latitude: typeof data.latitude === 'number' ? data.latitude : 0,
    longitude: typeof data.longitude === 'number' ? data.longitude : 0,
    placeId: typeof data.placeId === 'string' ? data.placeId : undefined,
    imageUrl: typeof data.imageUrl === 'string' && data.imageUrl.length > 0 ? data.imageUrl : undefined,
    galleryUrls: Array.isArray(data.galleryUrls) ? data.galleryUrls.filter((u): u is string => typeof u === 'string') : [],
    bestVisitingTime: typeof data.bestVisitingTime === 'string' ? data.bestVisitingTime : undefined,
    entryFeeNote: typeof data.entryFeeNote === 'string' ? data.entryFeeNote : undefined,
    visitingNote: typeof data.visitingNote === 'string' ? data.visitingNote : undefined,
    displayOrder: typeof data.displayOrder === 'number' ? data.displayOrder : 0,
    status: data.status === 'draft' ? 'draft' : 'published',
    translations:
      data.translations && typeof data.translations === 'object'
        ? (data.translations as Record<string, LocalizedPlaceText>)
        : undefined,
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : undefined,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
  };
}

function mapDocToBackup(id: string, data: Record<string, unknown>): ImageBackupRecord {
  return {
    id,
    entityType: data.entityType === 'attraction' ? 'attraction' : 'destination',
    entityId: String(data.entityId ?? ''),
    entityName: String(data.entityName ?? ''),
    originalUrl: String(data.originalUrl ?? ''),
    backupUrl: String(data.backupUrl ?? ''),
    attribution: String(data.attribution ?? ''),
    license: String(data.license ?? ''),
    backupStatus:
      data.backupStatus === 'backed_up' ||
      data.backupStatus === 'pending' ||
      data.backupStatus === 'external' ||
      data.backupStatus === 'missing' ||
      data.backupStatus === 'broken'
        ? data.backupStatus
        : 'pending',
    notes: String(data.notes ?? ''),
    updatedBy: String(data.updatedBy ?? ''),
    updatedAt: tsToIso(data.updatedAt) ?? new Date().toISOString(),
  };
}

export async function fetchPublishedAttractionsForDestination(
  parentDestinationId: string,
): Promise<Attraction[]> {
  const safeParentId = sanitizeFirestoreId(parentDestinationId);
  const q = query(
    collection(db, 'attractions'),
    where('parentDestinationId', '==', safeParentId),
    where('status', '==', 'published'),
    limit(100),
  );
  const snap = await getDocs(q);
  const items: Attraction[] = [];
  snap.forEach((docSnap) => {
    items.push(mapDocToAttraction(docSnap.id, docSnap.data()));
  });
  return sortAttractionsByOrder(items);
}

export async function fetchAllAttractionsAdmin(parentDestinationId?: string): Promise<Attraction[]> {
  const q = parentDestinationId
    ? query(
        collection(db, 'attractions'),
        where('parentDestinationId', '==', sanitizeFirestoreId(parentDestinationId)),
        limit(100),
      )
    : query(collection(db, 'attractions'), limit(100));
  const snap = await getDocs(q);
  const items: Attraction[] = [];
  snap.forEach((docSnap) => {
    items.push(mapDocToAttraction(docSnap.id, docSnap.data()));
  });
  return sortAttractionsByOrder(items);
}

export async function saveAttractionAdmin(
  attraction: Attraction,
  adminUid: string,
  isNew: boolean,
): Promise<{ ok: boolean; error?: string; saved?: Attraction }> {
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

  try {
    const ref = doc(db, 'attractions', safeId);
    const dataToWrite: Record<string, unknown> = {
      ...parsed.data,
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      dataToWrite.createdBy = adminUid;
      dataToWrite.createdAt = serverTimestamp();
    }
    await setDoc(ref, dataToWrite, { merge: !isNew });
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
  } catch (err) {
    return { ok: false, error: reportFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `attractions/${safeId}`) };
  }
}

export async function deleteAttractionAdmin(attractionId: string): Promise<{ ok: boolean; error?: string }> {
  const safeId = sanitizeFirestoreId(attractionId);
  try {
    await deleteDoc(doc(db, 'attractions', safeId));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: reportFirestoreError(err, OperationType.DELETE, `attractions/${safeId}`) };
  }
}

export async function persistAttractionOrdersAdmin(
  ordered: Attraction[],
  adminUid: string,
): Promise<{ ok: boolean; error?: string }> {
  if (ordered.length === 0) return { ok: true };
  try {
    const batch = writeBatch(db);
    ordered.forEach((item, idx) => {
      const ref = doc(db, 'attractions', sanitizeFirestoreId(item.id));
      batch.update(ref, {
        displayOrder: idx,
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: reportFirestoreError(err, OperationType.UPDATE, 'attractions/batch-reorder') };
  }
}

export async function cascadeDeleteOrDetachAttractions(
  ids: string[],
  mode: 'cascade' | 'detach',
  adminUid: string,
): Promise<{ ok: boolean; error?: string }> {
  if (ids.length === 0) return { ok: true };
  try {
    const batch = writeBatch(db);
    for (const id of ids) {
      const ref = doc(db, 'attractions', sanitizeFirestoreId(id));
      if (mode === 'cascade') {
        batch.delete(ref);
      } else {
        batch.update(ref, {
          parentDestinationId: 'unassigned',
          status: 'draft',
          updatedBy: adminUid,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: reportFirestoreError(err, OperationType.WRITE, 'attractions/delete-parent-cleanup') };
  }
}

export async function fetchImageBackupsAdmin(): Promise<ImageBackupRecord[]> {
  const q = query(collection(db, 'imageBackups'), limit(100));
  const snap = await getDocs(q);
  const items: ImageBackupRecord[] = [];
  snap.forEach((docSnap) => {
    items.push(mapDocToBackup(docSnap.id, docSnap.data()));
  });
  return items;
}

export async function saveImageBackupAdmin(
  record: Omit<ImageBackupRecord, 'updatedAt'>,
  adminUid: string,
): Promise<{ ok: boolean; error?: string; saved?: ImageBackupRecord }> {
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

  try {
    await setDoc(doc(db, 'imageBackups', safeId), {
      ...parsed.data,
      updatedAt: serverTimestamp(),
    });
    return {
      ok: true,
      saved: {
        ...parsed.data,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return { ok: false, error: reportFirestoreError(err, OperationType.WRITE, `imageBackups/${safeId}`) };
  }
}
