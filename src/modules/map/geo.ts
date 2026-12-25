import type { Destination } from '../../types/domain';

const EARTH_RADIUS_KM = 6371;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c);
}

export function computeRouteDistanceKm(stops: Pick<Destination, 'latitude' | 'longitude'>[]): number {
  if (stops.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < stops.length; i += 1) {
    total += haversineDistanceKm(
      stops[i - 1].latitude,
      stops[i - 1].longitude,
      stops[i].latitude,
      stops[i].longitude,
    );
  }
  return total;
}

export function findNearestDestinations(
  origin: Destination,
  all: Destination[],
  limit = 4,
): Array<{ destination: Destination; distanceKm: number }> {
  return all
    .filter((d) => d.id !== origin.id)
    .map((destination) => ({
      destination,
      distanceKm: haversineDistanceKm(
        origin.latitude,
        origin.longitude,
        destination.latitude,
        destination.longitude,
      ),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

/**
 * Projects geographic coordinates (lat/lon) onto our India SVG map viewBox (600 x 680).
 * Bounds: lat [6.5, 36.5], lon [67.5, 97.5]
 */
export function projectIndiaCoords(
  latitude: number,
  longitude: number,
  width = 600,
  height = 680,
): { x: number; y: number } {
  const minLon = 67.5;
  const maxLon = 97.5;
  const minLat = 6.5;
  const maxLat = 36.5;

  const padX = 36;
  const padY = 28;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;

  const normX = (longitude - minLon) / (maxLon - minLon);
  const normY = (maxLat - latitude) / (maxLat - minLat);

  return {
    x: Math.round((padX + Math.max(0, Math.min(1, normX)) * usableW) * 10) / 10,
    y: Math.round((padY + Math.max(0, Math.min(1, normY)) * usableH) * 10) / 10,
  };
}

export const INDIA_OUTLINE_PATH =
  'M 218 42 L 246 58 L 260 90 L 288 122 L 320 148 L 368 175 L 408 196 L 452 204 L 496 184 L 542 192 L 548 228 L 518 258 L 486 248 L 468 274 L 430 278 L 414 306 L 386 322 L 362 356 L 348 398 L 312 436 L 284 476 L 270 520 L 252 562 L 236 608 L 214 618 L 192 586 L 178 538 L 160 494 L 148 446 L 136 402 L 118 358 L 96 318 L 62 292 L 66 254 L 106 242 L 118 206 L 146 172 L 166 128 L 190 88 Z';

