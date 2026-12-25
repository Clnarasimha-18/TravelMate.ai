import { useEffect, useState } from 'react';
import type { Destination } from '../../types/domain';
import {
  fetchResolvedDestinationPhoto,
  getCachedResolvedPhoto,
  getCategoryFallbackHdPhoto,
  normalizeLegacyImageUrl,
} from '../../modules/destinations/photoResolver';
import { useLanguage } from '../../modules/i18n/LanguageContext';

interface DestinationMediaProps {
  destination: Destination;
  className?: string;
  loading?: 'lazy' | 'eager';
  onPhotoMeta?: (meta: { url: string; attribution: string | null; isRepresentative: boolean }) => void;
}

/**
 * Renders a crisp HD real-world photograph for every destination:
 * 1) Dedicated curated/uploaded HD photograph if present
 * 2) Exact HD Wikimedia Commons photograph fetched via /api/destination-photo
 * 3) Deterministic category-matched local HD photograph if offline or unavailable
 */
export function DestinationMedia({
  destination,
  className = '',
  loading = 'lazy',
  onPhotoMeta,
}: DestinationMediaProps) {
  const { td } = useLanguage();
  const directUrl = normalizeLegacyImageUrl(destination.imageUrl);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (directUrl) return directUrl;
    return getCachedResolvedPhoto(destination.id)?.url ?? null;
  });
  const [resolvedAttribution, setResolvedAttribution] = useState<string | null>(() => {
    if (directUrl) return 'Curated HD photograph';
    return getCachedResolvedPhoto(destination.id)?.attribution ?? null;
  });
  const [directFailed, setDirectFailed] = useState(false);
  const [wikiFailed, setWikiFailed] = useState(false);
  const [checkedRemote, setCheckedRemote] = useState<boolean>(() => {
    if (directUrl) return true;
    return getCachedResolvedPhoto(destination.id) !== null;
  });

  useEffect(() => {
    setDirectFailed(false);
    setWikiFailed(false);

    if (directUrl) {
      setResolvedUrl(directUrl);
      setResolvedAttribution('Curated HD photograph');
      setCheckedRemote(true);
      onPhotoMeta?.({ url: directUrl, attribution: 'Curated HD photograph', isRepresentative: false });
      return;
    }

    const cached = getCachedResolvedPhoto(destination.id);
    if (cached) {
      setResolvedUrl(cached.url);
      setResolvedAttribution(cached.attribution);
      setCheckedRemote(true);
      if (cached.url) {
        onPhotoMeta?.({ url: cached.url, attribution: cached.attribution, isRepresentative: false });
      }
      return;
    }

    let cancelled = false;
    setResolvedUrl(null);
    setResolvedAttribution(null);
    setCheckedRemote(false);

    fetchResolvedDestinationPhoto(destination).then((result) => {
      if (cancelled) return;
      setResolvedUrl(result.url);
      setResolvedAttribution(result.attribution);
      setCheckedRemote(true);
      if (result.url) {
        onPhotoMeta?.({ url: result.url, attribution: result.attribution, isRepresentative: false });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [destination.id, destination.name, destination.city, destination.state, directUrl]);

  const fallbackUrl = getCategoryFallbackHdPhoto(destination);
  const usingDirect = Boolean(directUrl && !directFailed);
  const usingWiki = Boolean(!usingDirect && resolvedUrl && !wikiFailed);
  const displayUrl = usingDirect
    ? (directUrl as string)
    : usingWiki
      ? (resolvedUrl as string)
      : fallbackUrl;
  const isRepresentative = !usingDirect && !usingWiki;

  useEffect(() => {
    if (checkedRemote && isRepresentative) {
      onPhotoMeta?.({
        url: fallbackUrl,
        attribution: 'Representative HD landscape photograph',
        isRepresentative: true,
      });
    }
  }, [checkedRemote, isRepresentative, fallbackUrl, onPhotoMeta]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-surface-muted">
      <img
        src={displayUrl}
        alt={
          isRepresentative
            ? `${td(destination.name)} — ${td(destination.city)}, ${td(destination.state)} (${td('Representative scenery')})`
            : `${td(destination.name)} — ${td(destination.city)}, ${td(destination.state)}`
        }
        title={resolvedAttribution ? td(resolvedAttribution) : undefined}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          if (usingDirect) {
            setDirectFailed(true);
          } else if (usingWiki) {
            setWikiFailed(true);
          }
        }}
        className={`h-full w-full object-cover object-center ${className}`}
      />
    </div>
  );
}
