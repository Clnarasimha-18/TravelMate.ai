import { Heart, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Destination } from '../../types/domain';
import { getCategoryShortLabel } from '../../config/appConfig';
import { useAppState } from '../../modules/auth/AuthContext';
import { useLanguage } from '../../modules/i18n/LanguageContext';
import { DestinationMedia } from './DestinationMedia';

interface DestinationCardProps {
  destination: Destination;
}

export function DestinationCard({ destination }: DestinationCardProps) {
  const { isFavourite, toggleFavourite } = useAppState();
  const { td, translateCategoryShort, translateType, translateSeason } = useLanguage();
  const fav = isFavourite(destination.id);

  const displayName = td(destination.name);
  const displayCity = td(destination.city);
  const displayState = td(destination.state);
  const displayCategory = translateCategoryShort(
    destination.category,
    getCategoryShortLabel(destination.category),
  );
  const displayDesc = td(destination.shortDescription);
  const displayType = translateType(destination.type);
  const displaySeason = translateSeason(destination.visitingInfo.bestSeason);

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(29,34,31,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-gold/70 hover:shadow-[0_10px_28px_-14px_rgba(27,67,50,0.22)] dark:hover:border-gold/50 dark:hover:shadow-[0_12px_30px_-14px_rgba(0,0,0,0.55)]">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-muted">
        <Link
          to={`/destinations/${destination.slug}`}
          className="block h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
          aria-label={`${td('View details for')} ${displayName}`}
        >
          <DestinationMedia
            destination={destination}
            className="transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        </Link>
        <button
          type="button"
          onClick={() => toggleFavourite(destination.id)}
          aria-label={
            fav
              ? `${td('Remove from favourites')}: ${displayName}`
              : `${td('Save to favourites')}: ${displayName}`
          }
          className={`absolute top-3 end-3 flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
            fav
              ? 'border-gold bg-accent text-white shadow-sm'
              : 'border-line bg-surface/95 text-ink-muted hover:border-gold hover:text-gold'
          }`}
        >
          <Heart className={`h-4 w-4 ${fav ? 'fill-current' : ''}`} />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center gap-1.5 text-xs text-ink-muted">
          <span className="truncate">{displayCity}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{displayState}</span>
          <span aria-hidden="true">·</span>
          <span className="shrink-0">{displayCategory}</span>
        </div>

        <Link
          to={`/destinations/${destination.slug}`}
          className="mt-1.5 flex items-start justify-between gap-2 text-ink transition-colors group-hover:text-accent"
        >
          <h3 className="font-display text-lg font-semibold leading-snug">{displayName}</h3>
          <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent rtl:-scale-x-100" />
        </Link>

        <p className="mt-1.5 mb-4 line-clamp-2 text-sm leading-relaxed text-ink-muted">
          {displayDesc}
        </p>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3 text-xs text-ink-subtle">
          <span className="truncate font-medium text-ink-muted">{displayType}</span>
          <span className="truncate tabular-nums">{displaySeason}</span>
        </div>
      </div>
    </article>
  );
}
