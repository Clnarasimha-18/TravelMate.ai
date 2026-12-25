import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { Link } from 'react-router-dom';
import { INDIA_OUTLINE_PATH, projectIndiaCoords } from '../../modules/map/geo';
import type { Attraction, Destination } from '../../types/domain';
import { useLanguage } from '../../modules/i18n/LanguageContext';

interface DestinationLocationMapProps {
  destination: Destination;
  nearbyDestinations?: Array<{ destination: Destination; distanceKm: number }>;
  linkedAttractions?: Attraction[];
  onJumpToFullMap?: () => void;
}

/**
 * Compact right-rail location summary card showing the destination pin,
 * coordinates, linked attraction count, and quick jump to the full-width
 * interactive hub-and-spoke map.
 */
export function DestinationLocationMap({
  destination,
  nearbyDestinations = [],
  linkedAttractions = [],
  onJumpToFullMap,
}: DestinationLocationMapProps) {
  const { td, formatNumber } = useLanguage();

  const mainPoint = projectIndiaCoords(destination.latitude, destination.longitude, 600, 680);
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${destination.latitude},${destination.longitude}`,
  )}`;

  const isIndiaBounds =
    destination.latitude >= 6 &&
    destination.latitude <= 38 &&
    destination.longitude >= 68 &&
    destination.longitude <= 98;

  return (
    <div className="rounded-xl border border-line bg-surface p-6">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold text-ink">{td('Location overview')}</h3>
        <MapPin className="h-4 w-4 text-gold" aria-hidden="true" />
      </div>

      <p className="mt-1 font-mono text-xs text-ink-subtle tabular-nums">
        {destination.latitude.toFixed(4)}°N, {destination.longitude.toFixed(4)}°E
      </p>

      <div className="mt-4 overflow-hidden rounded-lg border border-line bg-surface-muted/70 p-2">
        {isIndiaBounds ? (
          <svg
            viewBox="0 0 600 680"
            role="img"
            aria-label={`${td('Approximate geographic pin for')} ${td(destination.name)} (${td(destination.state)})`}
            className="mx-auto h-48 w-full max-w-[240px]"
          >
            <path
              d={INDIA_OUTLINE_PATH}
              fill="currentColor"
              className="text-canvas dark:text-[#1b2420]"
              stroke="currentColor"
              strokeWidth="3"
            />
            <path
              d={INDIA_OUTLINE_PATH}
              fill="none"
              className="text-line"
              stroke="currentColor"
              strokeWidth="3"
            />

            {nearbyDestinations.map(({ destination: near }) => {
              const p = projectIndiaCoords(near.latitude, near.longitude, 600, 680);
              return (
                <g key={near.id}>
                  <line
                    x1={mainPoint.x}
                    y1={mainPoint.y}
                    x2={p.x}
                    y2={p.y}
                    stroke="currentColor"
                    strokeDasharray="6 6"
                    strokeWidth="2"
                    className="text-ink-subtle/40"
                  />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r="8"
                    className="fill-gold/80 stroke-surface"
                    strokeWidth="2.5"
                  >
                    <title>{td(near.name)}</title>
                  </circle>
                </g>
              );
            })}

            <circle cx={mainPoint.x} cy={mainPoint.y} r="26" className="fill-accent/20" />
            <circle
              cx={mainPoint.x}
              cy={mainPoint.y}
              r="13"
              className="fill-accent stroke-white"
              strokeWidth="4"
            >
              <title>
                {td(destination.name)} ({td(destination.city)}, {td(destination.state)})
              </title>
            </circle>
          </svg>
        ) : (
          <div className="p-6 text-center text-xs text-ink-muted">
            <MapPin className="mx-auto h-6 w-6 text-gold" />
            <p className="mt-2 font-medium text-ink">
              {td(destination.city)}, {td(destination.country)}
            </p>
            <p className="mt-1 font-mono text-[11px] tabular-nums">
              {destination.latitude.toFixed(4)}°, {destination.longitude.toFixed(4)}°
            </p>
          </div>
        )}
      </div>

      {linkedAttractions.length > 0 && (
        <p className="mt-2.5 text-xs text-ink-muted">
          {formatNumber(linkedAttractions.length)} {td('published key attractions connected on the interactive map below.')}
        </p>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {onJumpToFullMap && (
          <button
            type="button"
            onClick={onJumpToFullMap}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{td('View Interactive Connections Map')}</span>
          </button>
        )}
        <Link
          to={`/map?focus=${encodeURIComponent(destination.id)}`}
          className="rounded-lg border border-line bg-surface-muted px-3.5 py-2 text-center text-xs font-medium text-ink transition-colors hover:border-accent hover:text-accent-text"
        >
          {td('Open in Map Explorer')}
        </Link>
        <a
          href={googleMapsUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-gold hover:text-ink"
        >
          <span>{td('Open exact pin in Google Maps')}</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}
