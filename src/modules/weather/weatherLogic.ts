import type { WeatherDailyForecast } from '../../types/domain';

export type WeatherVisualCategory = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';

export interface WmoDescription {
  label: string;
  category: WeatherVisualCategory;
}

/** Maps standard WMO weather interpretation codes returned by Open-Meteo. */
export function describeWmoCode(code: number): WmoDescription {
  if (code === 0) return { label: 'Clear sky', category: 'clear' };
  if (code === 1) return { label: 'Mainly clear', category: 'clear' };
  if (code === 2) return { label: 'Partly cloudy', category: 'cloudy' };
  if (code === 3) return { label: 'Overcast', category: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Foggy', category: 'fog' };
  if (code === 51 || code === 53 || code === 55) return { label: 'Light drizzle', category: 'rain' };
  if (code === 56 || code === 57) return { label: 'Freezing drizzle', category: 'rain' };
  if (code === 61 || code === 63) return { label: 'Rain showers', category: 'rain' };
  if (code === 65) return { label: 'Heavy rain', category: 'rain' };
  if (code === 66 || code === 67) return { label: 'Freezing rain', category: 'rain' };
  if (code === 71 || code === 73 || code === 75 || code === 77) return { label: 'Snowfall', category: 'snow' };
  if (code === 80 || code === 81 || code === 82) return { label: 'Passing showers', category: 'rain' };
  if (code === 85 || code === 86) return { label: 'Snow showers', category: 'snow' };
  if (code === 95 || code === 96 || code === 99) return { label: 'Thunderstorm', category: 'storm' };
  return { label: 'Variable conditions', category: 'cloudy' };
}

export function formatFreshness(isoTimestamp: string, nowMs = Date.now()): string {
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) return 'Recently fetched';
  const diffMin = Math.max(0, Math.floor((nowMs - parsed) / 60000));
  if (diffMin < 1) return 'Updated just now';
  if (diffMin === 1) return 'Updated 1 min ago';
  if (diffMin < 60) return `Updated ${diffMin} min ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs === 1) return 'Updated 1 hr ago';
  return `Updated ${diffHrs} hr ago`;
}

export function formatDayShort(isoDate: string): string {
  const parsed = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed)) return isoDate;
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(parsed));
}

export function summarizeForecast(daily: WeatherDailyForecast[]): {
  avgHighC: number | null;
  avgLowC: number | null;
  rainyDays: number;
  tip: string;
} {
  if (!daily.length) {
    return {
      avgHighC: null,
      avgLowC: null,
      rainyDays: 0,
      tip: 'Check local forecasts again closer to departure.',
    };
  }
  const avgHighC = Math.round(daily.reduce((s, d) => s + d.tempMaxC, 0) / daily.length);
  const avgLowC = Math.round(daily.reduce((s, d) => s + d.tempMinC, 0) / daily.length);
  const rainyDays = daily.filter((d) => (d.precipitationProbabilityMax ?? 0) >= 45).length;

  if (rainyDays >= 3) {
    return {
      avgHighC,
      avgLowC,
      rainyDays,
      tip: 'Carry rain protection and allow extra buffer time for road travel.',
    };
  }
  if (avgHighC >= 35) {
    return {
      avgHighC,
      avgLowC,
      rainyDays,
      tip: 'Warm days ahead — prioritize early mornings, sun protection, and hydration.',
    };
  }
  if (avgLowC <= 12) {
    return {
      avgHighC,
      avgLowC,
      rainyDays,
      tip: 'Cool mornings and evenings expected — pack warm layers for outdoor sightseeing.',
    };
  }
  return {
    avgHighC,
    avgLowC,
    rainyDays,
    tip: 'Comfortable temperatures overall for sightseeing across this forecast window.',
  };
}
