/**
 * Pure locale formatting helpers for dates, numbers, INR currency, and distances.
 * Underlying numeric and currency values are never altered during formatting.
 */

const INDIAN_LOCALE_CODES = new Set([
  'hi', 'te', 'ta', 'kn', 'ml', 'bn', 'mr', 'gu', 'pa', 'or', 'as', 'ur',
  'sa', 'kok', 'mai', 'ne', 'ks', 'sd', 'doi', 'brx', 'mni', 'sat',
]);

export function toIntlLocale(languageCode: string): string {
  const code = (languageCode || 'en').trim().toLowerCase();
  if (code === 'en') return 'en-IN';
  if (INDIAN_LOCALE_CODES.has(code)) return `${code}-IN`;
  return code;
}

export function formatLocalizedNumber(
  value: number,
  languageCode: string,
  options?: Intl.NumberFormatOptions,
): string {
  if (!Number.isFinite(value)) return '0';
  const locale = toIntlLocale(languageCode);
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return new Intl.NumberFormat('en-IN', options).format(value);
  }
}

export function formatLocalizedCurrencyInr(
  amount: number,
  languageCode: string,
  options?: { maximumFractionDigits?: number; minimumFractionDigits?: number },
): string {
  if (!Number.isFinite(amount)) return '₹0';
  const locale = toIntlLocale(languageCode);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: options?.maximumFractionDigits ?? 0,
      minimumFractionDigits: options?.minimumFractionDigits ?? 0,
    }).format(amount);
  } catch {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: options?.maximumFractionDigits ?? 0,
      minimumFractionDigits: options?.minimumFractionDigits ?? 0,
    }).format(amount);
  }
}

export function formatLocalizedDate(
  input: string | Date,
  languageCode: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  if (!input) return '';
  const date = typeof input === 'string'
    ? (/^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(`${input}T00:00:00`) : new Date(input))
    : input;
  if (Number.isNaN(date.getTime())) {
    return typeof input === 'string' ? input : '';
  }
  const locale = toIntlLocale(languageCode);
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-IN', options).format(date);
  }
}

export function formatLocalizedDistanceKm(
  distanceKm: number,
  languageCode: string,
  unitLabel = 'km',
): string {
  if (!Number.isFinite(distanceKm)) return `0 ${unitLabel}`;
  const formatted = formatLocalizedNumber(distanceKm, languageCode, {
    maximumFractionDigits: distanceKm < 10 ? 1 : 0,
  });
  return `${formatted} ${unitLabel}`;
}
