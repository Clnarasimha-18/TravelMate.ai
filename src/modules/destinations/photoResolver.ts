import type { Destination, DestinationCategoryId } from '../../types/domain';

export const HD_PHOTO_ASSETS = {
  tirumala: '/src/assets/images/dest_tirumala_1797928028040.jpg',
  tajMahal: '/src/assets/images/dest_taj_mahal_1797928027575.jpg',
  goaBeach: '/src/assets/images/dest_goa_beach_1797928028298.jpg',
  hampi: '/src/assets/images/dest_hampi_1797928028499.jpg',
  munnar: '/src/assets/images/dest_munnar_1797928029507.jpg',
  charminar: '/src/assets/images/dest_charminar_hd_1798008335693.jpg',
  srisailam: '/src/assets/images/dest_srisailam_hd_1798008334275.jpg',
  gandikota: '/src/assets/images/dest_gandikota_hd_1798008336878.jpg',
  borraCaves: '/src/assets/images/dest_borra_caves_hd_1798008336533.jpg',
  ramappaTemple: '/src/assets/images/dest_ramappa_temple_hd_1798008336825.jpg',
  nohkalikaiFalls: '/src/assets/images/dest_nohkalikai_falls_hd_1798008338148.jpg',
} as const;

/** Maps deprecated miniature JPG paths to their real HD photograph replacements. */
export const LEGACY_IMAGE_UPGRADES: Record<string, string> = {
  '/src/assets/images/dest_charminar_1798007730129.jpg': HD_PHOTO_ASSETS.charminar,
  '/src/assets/images/dest_srisailam_1798007731714.jpg': HD_PHOTO_ASSETS.srisailam,
  '/src/assets/images/dest_gandikota_1798007731092.jpg': HD_PHOTO_ASSETS.gandikota,
  '/src/assets/images/dest_borra_caves_1798007732168.jpg': HD_PHOTO_ASSETS.borraCaves,
  '/src/assets/images/dest_ramappa_temple_1798007733139.jpg': HD_PHOTO_ASSETS.ramappaTemple,
  '/src/assets/images/dest_nohkalikai_falls_1798007729825.jpg': HD_PHOTO_ASSETS.nohkalikaiFalls,
};

/** Guaranteed local HD photography fallback pool grouped by destination category. */
const CATEGORY_HD_FALLBACKS: Record<DestinationCategoryId, string[]> = {
  'temples-spiritual': [HD_PHOTO_ASSETS.tirumala, HD_PHOTO_ASSETS.ramappaTemple, HD_PHOTO_ASSETS.srisailam],
  'beaches-islands': [HD_PHOTO_ASSETS.goaBeach],
  'historical-monuments': [HD_PHOTO_ASSETS.tajMahal, HD_PHOTO_ASSETS.charminar, HD_PHOTO_ASSETS.hampi],
  'forts-palaces': [HD_PHOTO_ASSETS.hampi, HD_PHOTO_ASSETS.gandikota, HD_PHOTO_ASSETS.charminar],
  waterfalls: [HD_PHOTO_ASSETS.nohkalikaiFalls],
  'hill-stations': [HD_PHOTO_ASSETS.munnar, HD_PHOTO_ASSETS.srisailam],
  'mountains-valleys': [HD_PHOTO_ASSETS.gandikota, HD_PHOTO_ASSETS.munnar, HD_PHOTO_ASSETS.nohkalikaiFalls],
  'forests-parks': [HD_PHOTO_ASSETS.borraCaves, HD_PHOTO_ASSETS.srisailam, HD_PHOTO_ASSETS.nohkalikaiFalls],
  adventure: [HD_PHOTO_ASSETS.gandikota, HD_PHOTO_ASSETS.borraCaves, HD_PHOTO_ASSETS.nohkalikaiFalls],
  museums: [HD_PHOTO_ASSETS.charminar, HD_PHOTO_ASSETS.ramappaTemple, HD_PHOTO_ASSETS.tajMahal],
  attractions: [HD_PHOTO_ASSETS.charminar, HD_PHOTO_ASSETS.tajMahal, HD_PHOTO_ASSETS.hampi],
  wildlife: [HD_PHOTO_ASSETS.srisailam, HD_PHOTO_ASSETS.borraCaves, HD_PHOTO_ASSETS.munnar],
  'lakes-rivers': [HD_PHOTO_ASSETS.gandikota, HD_PHOTO_ASSETS.goaBeach, HD_PHOTO_ASSETS.nohkalikaiFalls],
  shopping: [HD_PHOTO_ASSETS.charminar, HD_PHOTO_ASSETS.hampi],
  'food-streets': [HD_PHOTO_ASSETS.charminar, HD_PHOTO_ASSETS.tajMahal],
  'amusement-parks': [HD_PHOTO_ASSETS.goaBeach, HD_PHOTO_ASSETS.charminar],
  'hidden-gems': [HD_PHOTO_ASSETS.borraCaves, HD_PHOTO_ASSETS.gandikota, HD_PHOTO_ASSETS.ramappaTemple, HD_PHOTO_ASSETS.nohkalikaiFalls],
};

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function normalizeLegacyImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  return LEGACY_IMAGE_UPGRADES[url] ?? url;
}

export function getCategoryFallbackHdPhoto(
  destination: Pick<Destination, 'id' | 'category'>,
): string {
  const pool = CATEGORY_HD_FALLBACKS[destination.category] ?? [HD_PHOTO_ASSETS.tajMahal];
  return pool[hashString(destination.id) % pool.length];
}

export function buildPhotoLookupUrl(
  destination: Pick<Destination, 'name' | 'city' | 'state'>,
): string {
  const params = new URLSearchParams({
    name: destination.name,
    city: destination.city,
    state: destination.state,
  });
  return `/api/destination-photo?${params.toString()}`;
}

export interface ResolvedPhoto {
  url: string | null;
  attribution: string | null;
  source: 'wikimedia' | 'none';
}

const CACHE_KEY = 'travelmate_ai_hd_photo_cache_v1';
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7;

interface CachedEntry {
  url: string | null;
  attribution: string | null;
  expiresAt: number;
}

const memoryCache = new Map<string, CachedEntry>();
let storageLoaded = false;

function ensureCacheLoaded(): void {
  if (storageLoaded) return;
  storageLoaded = true;
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CachedEntry>;
    const now = Date.now();
    for (const [k, v] of Object.entries(parsed)) {
      if (v && typeof v.expiresAt === 'number' && v.expiresAt > now) {
        memoryCache.set(k, v);
      }
    }
  } catch {
    // ignore corrupted cache
  }
}

function flushCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, CachedEntry> = {};
    let count = 0;
    for (const [k, v] of memoryCache.entries()) {
      obj[k] = v;
      count += 1;
      if (count >= 450) break;
    }
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
  } catch {
    // ignore storage quota
  }
}

export function getCachedResolvedPhoto(destinationId: string): ResolvedPhoto | null {
  ensureCacheLoaded();
  const entry = memoryCache.get(destinationId);
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return {
    url: entry.url,
    attribution: entry.attribution,
    source: entry.url ? 'wikimedia' : 'none',
  };
}

const inFlight = new Map<string, Promise<ResolvedPhoto>>();
const MAX_CONCURRENT = 4;
let activeRequests = 0;
const waitQueue: Array<() => void> = [];

function acquireSlot(): Promise<void> {
  if (activeRequests < MAX_CONCURRENT) {
    activeRequests += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeRequests += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeRequests = Math.max(0, activeRequests - 1);
  const next = waitQueue.shift();
  if (next) next();
}

export async function fetchResolvedDestinationPhoto(
  destination: Pick<Destination, 'id' | 'name' | 'city' | 'state'>,
): Promise<ResolvedPhoto> {
  ensureCacheLoaded();
  const cached = getCachedResolvedPhoto(destination.id);
  if (cached) return cached;

  const existingPromise = inFlight.get(destination.id);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<ResolvedPhoto> => {
    await acquireSlot();
    try {
      const resp = await fetch(buildPhotoLookupUrl(destination));
      if (!resp.ok) {
        return { url: null, attribution: null, source: 'none' };
      }
      const data = (await resp.json()) as {
        imageUrl?: string | null;
        attribution?: string | null;
        source?: 'wikimedia' | 'none';
      };
      const result: ResolvedPhoto = {
        url: data.imageUrl ?? null,
        attribution: data.attribution ?? null,
        source: data.imageUrl ? 'wikimedia' : 'none',
      };
      memoryCache.set(destination.id, {
        url: result.url,
        attribution: result.attribution,
        expiresAt: Date.now() + (result.url ? CACHE_TTL_MS : 1000 * 60 * 30),
      });
      flushCache();
      return result;
    } catch {
      return { url: null, attribution: null, source: 'none' };
    } finally {
      releaseSlot();
      inFlight.delete(destination.id);
    }
  })();

  inFlight.set(destination.id, promise);
  return promise;
}
