import { useEffect, useState } from 'react';
import { Compass, MapPin } from 'lucide-react';
import type { Destination, DestinationCategoryId } from '../../types/domain';
import {
  fetchResolvedDestinationPhoto,
  getCachedResolvedPhoto,
  normalizeLegacyImageUrl,
} from '../../modules/destinations/photoResolver';
import { useLanguage } from '../../modules/i18n/LanguageContext';

interface DestinationMediaProps {
  destination: Destination;
  className?: string;
  loading?: 'lazy' | 'eager';
  onPhotoMeta?: (meta: { url: string; attribution: string | null; isRepresentative: boolean }) => void;
}

const CATEGORY_GRADIENTS: Record<DestinationCategoryId, string> = {
  'temples-spiritual': 'from-[#2e1e0f] via-[#5c3d1e] to-[#1a130b]',
  'beaches-islands': 'from-[#0b2a3b] via-[#13536b] to-[#081a24]',
  'historical-monuments': 'from-[#1b2e26] via-[#2b4d3e] to-[#101a15]',
  'forts-palaces': 'from-[#331b14] via-[#663626] to-[#1a0e0a]',
  waterfalls: 'from-[#0b2d36] via-[#155a66] to-[#081c21]',
  'hill-stations': 'from-[#102b20] via-[#1d523d] to-[#0a1a14]',
  'mountains-valleys': 'from-[#172630] via-[#2a4a5e] to-[#0e171d]',
  'forests-parks': 'from-[#102618] via-[#1d4a2d] to-[#0a170f]',
  adventure: 'from-[#281e12] via-[#523c1f] to-[#17110a]',
  museums: 'from-[#221f2e] via-[#403857] to-[#13111a]',
  attractions: 'from-[#132924] via-[#214f44] to-[#0c1a16]',
  wildlife: 'from-[#1a2914] via-[#345227] to-[#0f170b]',
  'lakes-rivers': 'from-[#0c2633] via-[#164b66] to-[#08171f]',
  shopping: 'from-[#2e1c26] via-[#5e334a] to-[#1a0f15]',
  'food-streets': 'from-[#332010] via-[#69401d] to-[#1c1209]',
  'amusement-parks': 'from-[#1d2238] via-[#34406e] to-[#101321]',
  'hidden-gems': 'from-[#142923] via-[#244c40] to-[#0b1714]',
};

/**
 * Renders a crisp HD real-world photograph for every destination:
 * 1) Dedicated curated/uploaded HD photograph if present
 * 2) Exact HD Wikimedia Commons / Wikipedia photograph fetched via /api/destination-photo
 * 3) Unique luxury destination poster card (NEVER shows an unrelated monument photo!)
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

  const usingDirect = Boolean(directUrl && !directFailed);
  const usingWiki = Boolean(!usingDirect && resolvedUrl && !wikiFailed);
  const displayUrl = usingDirect
    ? (directUrl as string)
    : usingWiki
      ? (resolvedUrl as string)
      : null;

  if (!displayUrl) {
    const grad = CATEGORY_GRADIENTS[destination.category] ?? 'from-[#132924] via-[#214f44] to-[#0c1a16]';
    return (
      <div
        className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br p-5 text-center text-white ${grad} ${className}`}
        aria-label={`${td(destination.name)} — ${td(destination.city)}, ${td(destination.state)}`}
      >
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,rgba(212,175,106,0.22),transparent_55%)]" />
        <div className={`relative flex h-11 w-11 items-center justify-center rounded-full border border-[#d4af6a]/45 bg-black/25 text-[#d4af6a] ${!checkedRemote ? 'animate-pulse' : ''}`}>
          <Compass className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="relative mt-2.5 line-clamp-2 max-w-[90%] font-display text-sm font-semibold leading-snug text-white drop-shadow sm:text-base">
          {td(destination.name)}
        </div>
        <div className="relative mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-100/85">
          <MapPin className="h-3 w-3 text-[#d4af6a]" aria-hidden="true" />
          <span>{td(destination.city)}, {td(destination.state)}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-surface-muted">
      <img
        src={displayUrl}
        alt={`${td(destination.name)} — ${td(destination.city)}, ${td(destination.state)}`}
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
