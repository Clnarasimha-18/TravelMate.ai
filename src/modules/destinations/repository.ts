import type { Destination } from '../../types/domain';
import { SEED_DESTINATIONS } from './seedData';
import { EXPANDED_INDIA_DESTINATIONS } from './indiaCatalogData';
import { INDIA_FAMOUS_EXPANSION_DESTINATIONS } from './indiaExpansionData';
import { normalizeLegacyImageUrl } from './photoResolver';

const STORAGE_KEY = 'travelmate_ai_destinations_v1';
const CATALOG_VERSION_KEY = 'travelmate_ai_catalog_version';
const CURRENT_CATALOG_VERSION = 'v4-india-50-expansion';

/** Complete merged seed catalog (31 flagship + 360+ pan-India destinations across all 28 states & 8 UTs). */
export const ALL_SEED_DESTINATIONS: Destination[] = (() => {
  const seen = new Set<string>();
  const combined: Destination[] = [];
  for (const item of [
    ...SEED_DESTINATIONS,
    ...EXPANDED_INDIA_DESTINATIONS,
    ...INDIA_FAMOUS_EXPANSION_DESTINATIONS,
  ]) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      combined.push(item);
    }
  }
  return combined;
})();

function upgradeLegacyPhotos(items: Destination[]): Destination[] {
  const seedById = new Map(ALL_SEED_DESTINATIONS.map((s) => [s.id, s]));
  return items.map((d) => {
    const upgradedUrl = normalizeLegacyImageUrl(d.imageUrl);
    const seed = seedById.get(d.id);
    const nextUrl = upgradedUrl ?? seed?.imageUrl;
    const upgradedGallery = (d.galleryUrls ?? []).map((u) => normalizeLegacyImageUrl(u) ?? u);
    const nextGallery =
      upgradedGallery.length > 0
        ? upgradedGallery
        : seed?.galleryUrls?.length
          ? seed.galleryUrls
          : nextUrl
            ? [nextUrl]
            : [];
    if (nextUrl === d.imageUrl && upgradedGallery.every((u, i) => u === d.galleryUrls?.[i])) {
      return d;
    }
    return { ...d, imageUrl: nextUrl, galleryUrls: nextGallery };
  });
}

/**
 * Repository layer isolating persistence from UI components.
 * Merges newly seeded catalog entries cleanly when catalog version advances
 * while preserving user/admin-created destinations.
 */
export function loadDestinations(): Destination[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const savedVersion = localStorage.getItem(CATALOG_VERSION_KEY);
    if (!raw) {
      localStorage.setItem(CATALOG_VERSION_KEY, CURRENT_CATALOG_VERSION);
      return [...ALL_SEED_DESTINATIONS];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      localStorage.setItem(CATALOG_VERSION_KEY, CURRENT_CATALOG_VERSION);
      return [...ALL_SEED_DESTINATIONS];
    }

    const existing = upgradeLegacyPhotos(parsed as Destination[]);
    if (savedVersion !== CURRENT_CATALOG_VERSION) {
      const existingIds = new Set(existing.map((d) => d.id));
      const newSeeds = ALL_SEED_DESTINATIONS.filter((d) => !existingIds.has(d.id));
      const merged = [...existing, ...newSeeds];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      localStorage.setItem(CATALOG_VERSION_KEY, CURRENT_CATALOG_VERSION);
      return merged;
    }

    return existing;
  } catch {
    return [...ALL_SEED_DESTINATIONS];
  }
}

export function persistDestinations(items: Destination[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    localStorage.setItem(CATALOG_VERSION_KEY, CURRENT_CATALOG_VERSION);
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export function resetDestinationsToSeed(): Destination[] {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.setItem(CATALOG_VERSION_KEY, CURRENT_CATALOG_VERSION);
  } catch {
    // Ignore
  }
  return [...ALL_SEED_DESTINATIONS];
}

export function slugifyDestinationName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}
