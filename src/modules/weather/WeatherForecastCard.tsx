import { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  RefreshCw,
  Sun,
  Wind,
} from 'lucide-react';
import type { WeatherSnapshot } from '../../types/domain';
import {
  describeWmoCode,
  formatFreshness,
  summarizeForecast,
} from './weatherLogic';
import { useLanguage } from '../i18n/LanguageContext';

interface WeatherForecastCardProps {
  latitude: number;
  longitude: number;
  placeName: string;
  days?: number;
  compact?: boolean;
}

function WeatherGlyph({ code, className = 'h-5 w-5' }: { code: number; className?: string }) {
  const { category } = describeWmoCode(code);
  switch (category) {
    case 'clear':
      return <Sun className={`${className} text-amber-500`} />;
    case 'fog':
      return <CloudFog className={`${className} text-ink-subtle`} />;
    case 'rain':
      return <CloudRain className={`${className} text-sky-600 dark:text-sky-400`} />;
    case 'snow':
      return <CloudSnow className={`${className} text-sky-400`} />;
    case 'storm':
      return <CloudLightning className={`${className} text-amber-600 dark:text-amber-400`} />;
    default:
      return <Cloud className={`${className} text-ink-muted`} />;
  }
}

export function WeatherForecastCard({
  latitude,
  longitude,
  placeName,
  days = 7,
  compact = false,
}: WeatherForecastCardProps) {
  const { tx, td, formatDate, formatNumber } = useLanguage();
  const [data, setData] = useState<WeatherSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadWeather = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          lat: String(latitude),
          lng: String(longitude),
          days: String(Math.max(1, Math.min(14, days))),
        });
        if (force) params.set('refresh', '1');
        const res = await fetch(`/api/weather?${params.toString()}`);
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || 'Weather forecast is temporarily unavailable.');
        }
        const snapshot = (await res.json()) as WeatherSnapshot;
        setData(snapshot);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load weather forecast.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [latitude, longitude, days],
  );

  useEffect(() => {
    void loadWeather(false);
  }, [loadWeather]);

  const summary = data ? summarizeForecast(data.daily) : null;

  return (
    <section
      data-testid="weather-forecast-card"
      className={`rounded-2xl border border-line bg-surface ${compact ? 'p-4' : 'p-6'}`}
      aria-label={`${td('Live weather forecast for')} ${td(placeName)}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className={`font-display font-semibold text-ink ${compact ? 'text-base' : 'text-lg'}`}>
            {tx('weatherIn', { place: td(placeName) })}
          </h3>
          <p className="mt-0.5 text-xs text-ink-subtle">
            {data
              ? `${tx('forecastLabel', { days: formatNumber(days) })} · ${td(formatFreshness(data.fetchedAt))}`
              : `${tx('forecastLabel', { days: formatNumber(days) })}…`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadWeather(true)}
          disabled={loading || refreshing}
          aria-label={td('Refresh weather forecast')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-muted px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:border-accent-text hover:text-ink disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{tx('refresh')}</span>
        </button>
      </div>

      {loading && !data && (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-lg bg-surface-muted" />
          ))}
        </div>
      )}

      {error && !data && (
        <div className="mt-4 rounded-lg border border-line bg-surface-muted px-4 py-3 text-xs text-ink-muted">
          <p>{td(error)}</p>
          <button
            type="button"
            onClick={() => void loadWeather(true)}
            className="mt-2 font-semibold text-accent-text hover:underline"
          >
            {td('Try again')}
          </button>
        </div>
      )}

      {data && (
        <div className="mt-4 space-y-4">
          {data.current && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-surface-muted px-4 py-3">
              <div className="flex items-center gap-3">
                <WeatherGlyph code={data.current.weatherCode} className="h-8 w-8" />
                <div>
                  <div className="font-display text-2xl font-semibold tabular-nums text-ink">
                    {formatNumber(Math.round(data.current.temperatureC))}°C
                  </div>
                  <div className="text-xs text-ink-muted">{td(data.current.conditionLabel)}</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Wind className="h-3.5 w-3.5 text-ink-subtle" />
                  {formatNumber(Math.round(data.current.windSpeedKmh))} km/h {tx('windLabel')}
                </span>
                {summary && summary.avgHighC !== null && summary.avgLowC !== null && (
                  <span className="tabular-nums">
                    {td('Avg')} {formatNumber(summary.avgLowC)}°–{formatNumber(summary.avgHighC)}°C
                  </span>
                )}
              </div>
            </div>
          )}

          <div className={`grid gap-2 ${compact ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-7' : 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-7'}`}>
            {data.daily.slice(0, days).map((day) => (
              <div
                key={day.date}
                className="flex flex-col items-center rounded-xl border border-line bg-surface-muted/60 px-2 py-2.5 text-center"
              >
                <span className="text-[11px] font-medium text-ink-muted whitespace-nowrap">
                  {formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                </span>
                <WeatherGlyph code={day.weatherCode} className="my-1.5 h-5 w-5" />
                <span className="text-xs font-semibold tabular-nums text-ink">
                  {formatNumber(Math.round(day.tempMaxC))}° / <span className="font-normal text-ink-subtle">{formatNumber(Math.round(day.tempMinC))}°</span>
                </span>
                <span className="mt-1 inline-flex items-center gap-0.5 text-[10px] tabular-nums text-ink-subtle">
                  <Droplets className="h-2.5 w-2.5 text-sky-500" />
                  {formatNumber(day.precipitationProbabilityMax ?? 0)}%
                </span>
              </div>
            ))}
          </div>

          {summary && (
            <p className="text-xs leading-relaxed text-ink-muted">{td(summary.tip)}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-[11px] text-ink-subtle">
            <span>{td('Timezone')}: {data.timezone}</span>
            <a
              href="https://open-meteo.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-accent-text hover:underline"
            >
              {td(data.sourceAttribution)}
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
