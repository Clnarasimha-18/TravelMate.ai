const PURE_NON_TRANSLATABLE_RE = /^[\d\s.,:;!?@#$%^&*()_+\-=[\]{}|\\/<>~`'"°–—·•…]+$/;
const URL_RE = /^(https?:\/\/|mailto:|www\.)/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function buildTranslationStorageKey(languageCode: string): string {
  return `travelmate_ai_tr_cache_v1_${languageCode.trim().toLowerCase()}`;
}

export function normalizeTranslationText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function shouldTranslateText(raw: string, targetCode: string): boolean {
  const code = targetCode.trim().toLowerCase();
  if (!code || code === 'en') return false;
  const text = normalizeTranslationText(raw);
  if (!text) return false;
  if (text.length > 800) return false;
  if (URL_RE.test(text) || EMAIL_RE.test(text)) return false;
  if (PURE_NON_TRANSLATABLE_RE.test(text)) return false;
  // Require at least one letter (Latin or Unicode letter)
  if (!/\p{L}/u.test(text)) return false;
  return true;
}

export function deduplicateTexts(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = normalizeTranslationText(item);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function chunkStrings(
  items: string[],
  maxBatchSize = 36,
  maxTotalChars = 3200,
): string[][] {
  const unique = deduplicateTexts(items);
  const chunks: string[][] = [];
  let current: string[] = [];
  let chars = 0;

  for (const item of unique) {
    const itemLen = item.length;
    if (
      current.length > 0 &&
      (current.length >= maxBatchSize || chars + itemLen > maxTotalChars)
    ) {
      chunks.push(current);
      current = [];
      chars = 0;
    }
    current.push(item);
    chars += itemLen;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

export function pruneTranslationCache(
  entries: Record<string, string>,
  maxEntries = 1400,
): Record<string, string> {
  const keys = Object.keys(entries);
  if (keys.length <= maxEntries) return entries;
  const keep = keys.slice(keys.length - maxEntries);
  const next: Record<string, string> = {};
  for (const k of keep) {
    next[k] = entries[k];
  }
  return next;
}

export function interpolateTemplate(
  template: string,
  vars?: Record<string, string | number>,
): string {
  if (!vars) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match,
  );
}

export function formatSeasonRange(season: string): string {
  return season.includes(' to ')
    ? `${season.split(' to ')[0]}–${season.split(' to ')[1]}`
    : season;
}
