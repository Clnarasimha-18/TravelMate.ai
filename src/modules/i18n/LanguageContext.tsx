import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { EN_TRANSLATIONS, type TranslationKey } from './en';
import {
  getLanguageAiLabel,
  getLanguageOption,
  hasStaticTranslation,
  normalizeLanguageCode,
  resolveTranslation,
  type LanguageOption,
} from './languages';
import {
  EXTRA_EN,
  hasStaticExtraTranslation,
  resolveExtraTranslation,
  type ExtraKey,
} from './phase5Strings';
import {
  buildTranslationStorageKey,
  chunkStrings,
  formatSeasonRange,
  interpolateTemplate,
  normalizeTranslationText,
  pruneTranslationCache,
  shouldTranslateText,
} from './translationBatcher';

import { lookupDomainGlossary } from './domainGlossary';
import {
  formatLocalizedCurrencyInr,
  formatLocalizedDate,
  formatLocalizedDistanceKm,
  formatLocalizedNumber,
} from './localeFormat';

const LANGUAGE_STORAGE_KEY = 'travelmate_ai_lang_v1';

interface LanguageContextValue {
  languageCode: string;
  language: LanguageOption;
  aiLanguageLabel: string;
  isTranslating: boolean;
  setLanguageCode: (code: string) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  tx: (key: ExtraKey, vars?: Record<string, string | number>) => string;
  td: (text: string) => string;
  translateCategoryShort: (categoryId: string, fallback: string) => string;
  translateRegion: (regionName: string) => string;
  translateType: (type: string) => string;
  translateSeason: (season: string) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatCurrencyInr: (
    amount: number,
    options?: { maximumFractionDigits?: number; minimumFractionDigits?: number },
  ) => string;
  formatDate: (input: string | Date, options?: Intl.DateTimeFormatOptions) => string;
  formatDistanceKm: (distanceKm: number, unitLabel?: string) => string;
}

const CATEGORY_KEY_MAP: Partial<Record<string, TranslationKey>> = {
  'temples-spiritual': 'catTemples',
  'beaches-islands': 'catBeaches',
  'historical-monuments': 'catMonuments',
  'forts-palaces': 'catForts',
  waterfalls: 'catWaterfalls',
  'hill-stations': 'catHillStations',
  'mountains-valleys': 'catValleys',
  'forests-parks': 'catForests',
  'lakes-rivers': 'catLakes',
  'hidden-gems': 'catHiddenGems',
};

const REGION_KEY_MAP: Record<string, TranslationKey> = {
  'South India': 'regSouthIndia',
  'West India': 'regWestIndia',
  'North India': 'regNorthIndia',
  'Northeast India': 'regNortheastIndia',
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readInitialLanguageCode(): string {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (stored) return normalizeLanguageCode(stored);
  } catch {
    // ignore storage errors
  }
  return 'en';
}

function readCachedTranslations(code: string): Record<string, string> {
  if (code === 'en') return {};
  try {
    const raw = localStorage.getItem(buildTranslationStorageKey(code));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeCachedTranslations(code: string, cache: Record<string, string>): void {
  if (code === 'en') return;
  try {
    const pruned = pruneTranslationCache(cache, 1400);
    localStorage.setItem(buildTranslationStorageKey(code), JSON.stringify(pruned));
  } catch {
    // ignore storage quota errors
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [languageCode, setLanguageCodeState] = useState<string>(() => readInitialLanguageCode());
  const [cacheVersion, setCacheVersion] = useState(0);
  const [inFlightCount, setInFlightCount] = useState(0);

  const language = useMemo(() => getLanguageOption(languageCode), [languageCode]);
  const aiLanguageLabel = useMemo(() => getLanguageAiLabel(languageCode), [languageCode]);

  const cacheRef = useRef<Record<string, string>>(readCachedTranslations(languageCode));
  const cacheLangRef = useRef<string>(languageCode);
  const pendingQueueRef = useRef<Set<string>>(new Set());
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const retryCountRef = useRef<Map<string, number>>(new Map());
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    };
  }, []);

  // Synchronize document metadata & reset cache bucket on language change
  useEffect(() => {
    document.documentElement.lang = language.code;
    document.documentElement.dir = language.dir;
  }, [language]);

  if (cacheLangRef.current !== languageCode) {
    cacheLangRef.current = languageCode;
    cacheRef.current = readCachedTranslations(languageCode);
    pendingQueueRef.current.clear();
    inFlightKeysRef.current.clear();
    retryCountRef.current.clear();
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
  }

  const flushQueue = useCallback((targetCode: string, targetLabel: string) => {
    if (targetCode === 'en') return;
    if (cacheLangRef.current !== targetCode) return;

    const batchItems = Array.from(pendingQueueRef.current);
    pendingQueueRef.current.clear();
    if (batchItems.length === 0) return;

    const toFetch = batchItems.filter(
      (item) =>
        !lookupDomainGlossary(targetCode, item) &&
        !Object.prototype.hasOwnProperty.call(cacheRef.current, item) &&
        !inFlightKeysRef.current.has(item) &&
        (retryCountRef.current.get(item) ?? 0) < 2,
    );
    if (toFetch.length === 0) return;

    const chunks = chunkStrings(toFetch, 24, 2200);
    for (const chunk of chunks) {
      for (const item of chunk) inFlightKeysRef.current.add(item);
      setInFlightCount((c) => c + 1);

      void fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetCode,
          targetLanguage: targetLabel,
          texts: chunk,
        }),
      })
        .then(async (res) => {
          if (!res.ok) return { translations: {}, fallback: true };
          return (await res.json()) as {
            translations?: Record<string, string>;
            fallback?: boolean;
          };
        })
        .then((data) => {
          if (!mountedRef.current || cacheLangRef.current !== targetCode) return;
          const map = data?.translations ?? {};
          let changed = false;
          for (const original of chunk) {
            const translated = map[original];
            if (typeof translated === 'string' && translated.trim()) {
              if (!data?.fallback || translated !== original) {
                retryCountRef.current.delete(original);
                if (cacheRef.current[original] !== translated) {
                  cacheRef.current[original] = translated;
                  changed = true;
                }
              } else {
                const next = (retryCountRef.current.get(original) ?? 0) + 1;
                retryCountRef.current.set(original, next);
              }
            } else {
              const next = (retryCountRef.current.get(original) ?? 0) + 1;
              retryCountRef.current.set(original, next);
            }
          }
          if (changed) {
            writeCachedTranslations(targetCode, cacheRef.current);
            setCacheVersion((v) => v + 1);
          }
        })
        .catch(() => {
          if (cacheLangRef.current === targetCode) {
            for (const original of chunk) {
              const next = (retryCountRef.current.get(original) ?? 0) + 1;
              retryCountRef.current.set(original, next);
            }
          }
        })
        .finally(() => {
          if (cacheLangRef.current === targetCode) {
            for (const original of chunk) inFlightKeysRef.current.delete(original);
          }
          if (mountedRef.current) {
            setInFlightCount((c) => Math.max(0, c - 1));
          }
        });
    }
  }, []);

  const scheduleTranslation = useCallback(
    (raw: string) => {
      const code = languageCode;
      if (!shouldTranslateText(raw, code)) return;
      const clean = normalizeTranslationText(raw);
      if (
        lookupDomainGlossary(code, clean) ||
        Object.prototype.hasOwnProperty.call(cacheRef.current, clean) ||
        inFlightKeysRef.current.has(clean) ||
        (retryCountRef.current.get(clean) ?? 0) >= 2
      ) {
        return;
      }
      pendingQueueRef.current.add(clean);
      if (!flushTimerRef.current) {
        const label = getLanguageAiLabel(code);
        flushTimerRef.current = setTimeout(() => {
          flushTimerRef.current = null;
          flushQueue(code, label);
        }, 60);
      }
    },
    [languageCode, flushQueue],
  );

  const td = useCallback(
    (raw: string): string => {
      if (!raw || languageCode === 'en') return raw;
      // Access cacheVersion so consumers re-render once batched translations resolve
      void cacheVersion;
      const clean = normalizeTranslationText(raw);
      if (!clean) return raw;
      const glossaryHit = lookupDomainGlossary(languageCode, clean);
      if (glossaryHit) return glossaryHit;
      const hit = cacheRef.current[clean];
      if (hit) return hit;
      scheduleTranslation(clean);
      return raw;
    },
    [languageCode, cacheVersion, scheduleTranslation],
  );

  const setLanguageCode = useCallback((code: string) => {
    const next = normalizeLanguageCode(code);
    setLanguageCodeState(next);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => {
      if (hasStaticTranslation(languageCode, key)) {
        return resolveTranslation(languageCode, key, vars);
      }
      const enText = EN_TRANSLATIONS[key];
      const translatedTemplate = td(enText);
      return interpolateTemplate(translatedTemplate, vars);
    },
    [languageCode, td],
  );

  const tx = useCallback(
    (key: ExtraKey, vars?: Record<string, string | number>) => {
      if (hasStaticExtraTranslation(languageCode, key)) {
        return resolveExtraTranslation(languageCode, key, vars);
      }
      const enText = EXTRA_EN[key];
      const translatedTemplate = td(enText);
      return interpolateTemplate(translatedTemplate, vars);
    },
    [languageCode, td],
  );

  const translateCategoryShort = useCallback(
    (categoryId: string, fallback: string) => {
      const key = CATEGORY_KEY_MAP[categoryId];
      if (key && hasStaticTranslation(languageCode, key)) {
        return resolveTranslation(languageCode, key);
      }
      return td(fallback);
    },
    [languageCode, td],
  );

  const translateRegion = useCallback(
    (regionName: string) => {
      const key = REGION_KEY_MAP[regionName];
      if (key && hasStaticTranslation(languageCode, key)) {
        return resolveTranslation(languageCode, key);
      }
      return td(regionName);
    },
    [languageCode, td],
  );

  const translateType = useCallback((type: string) => td(type), [td]);

  const translateSeason = useCallback(
    (season: string) => td(formatSeasonRange(season)),
    [td],
  );

  const formatNumber = useCallback(
    (num: number, options?: Intl.NumberFormatOptions) =>
      formatLocalizedNumber(num, languageCode, options),
    [languageCode],
  );

  const formatCurrencyInr = useCallback(
    (amount: number, options?: { maximumFractionDigits?: number; minimumFractionDigits?: number }) =>
      formatLocalizedCurrencyInr(amount, languageCode, options),
    [languageCode],
  );

  const formatDate = useCallback(
    (input: string | Date, options?: Intl.DateTimeFormatOptions) =>
      formatLocalizedDate(input, languageCode, options),
    [languageCode],
  );

  const formatDistanceKm = useCallback(
    (distanceKm: number, unitLabel = 'km') =>
      formatLocalizedDistanceKm(distanceKm, languageCode, unitLabel),
    [languageCode],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      languageCode,
      language,
      aiLanguageLabel,
      isTranslating: inFlightCount > 0,
      setLanguageCode,
      t,
      tx,
      td,
      translateCategoryShort,
      translateRegion,
      translateType,
      translateSeason,
      formatNumber,
      formatCurrencyInr,
      formatDate,
      formatDistanceKm,
    }),
    [
      languageCode,
      language,
      aiLanguageLabel,
      inFlightCount,
      setLanguageCode,
      t,
      tx,
      td,
      translateCategoryShort,
      translateRegion,
      translateType,
      translateSeason,
      formatNumber,
      formatCurrencyInr,
      formatDate,
      formatDistanceKm,
    ],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return ctx;
}
