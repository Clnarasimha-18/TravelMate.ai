import { EN_TRANSLATIONS, type TranslationDictionary, type TranslationKey } from './en';
import { INDIAN_LOCALES } from './localesIndian';
import { WORLD_LOCALES } from './localesWorld';
import { interpolateTemplate } from './translationBatcher';

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  group: 'indian' | 'world';
  dir: 'ltr' | 'rtl';
  hasFullUi: boolean;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  // English + All 22 Scheduled Languages of India
  { code: 'en', name: 'English', nativeName: 'English', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', group: 'indian', dir: 'ltr', hasFullUi: true },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', group: 'indian', dir: 'rtl', hasFullUi: true },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', group: 'indian', dir: 'ltr', hasFullUi: false },
  { code: 'sa', name: 'Sanskrit', nativeName: 'संस्कृतम्', group: 'indian', dir: 'ltr', hasFullUi: false },
  { code: 'ks', name: 'Kashmiri', nativeName: 'کٲشُر', group: 'indian', dir: 'rtl', hasFullUi: false },
  { code: 'kok', name: 'Konkani', nativeName: 'कोंकणी', group: 'indian', dir: 'ltr', hasFullUi: false },
  { code: 'mai', name: 'Maithili', nativeName: 'मैथिली', group: 'indian', dir: 'ltr', hasFullUi: false },
  { code: 'mni', name: 'Manipuri', nativeName: 'মৈতৈলোন্', group: 'indian', dir: 'ltr', hasFullUi: false },
  { code: 'ne', name: 'Nepali', nativeName: 'नेपाली', group: 'indian', dir: 'ltr', hasFullUi: false },
  { code: 'sat', name: 'Santali', nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ', group: 'indian', dir: 'ltr', hasFullUi: false },
  { code: 'sd', name: 'Sindhi', nativeName: 'سنڌي', group: 'indian', dir: 'rtl', hasFullUi: false },
  { code: 'doi', name: 'Dogri', nativeName: 'डोगरी', group: 'indian', dir: 'ltr', hasFullUi: false },
  { code: 'brx', name: 'Bodo', nativeName: 'बड़ो', group: 'indian', dir: 'ltr', hasFullUi: false },

  // Major International Languages
  { code: 'es', name: 'Spanish', nativeName: 'Español', group: 'world', dir: 'ltr', hasFullUi: true },
  { code: 'fr', name: 'French', nativeName: 'Français', group: 'world', dir: 'ltr', hasFullUi: true },
  { code: 'de', name: 'German', nativeName: 'Deutsch', group: 'world', dir: 'ltr', hasFullUi: true },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', group: 'world', dir: 'rtl', hasFullUi: true },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', group: 'world', dir: 'ltr', hasFullUi: true },
  { code: 'zh', name: 'Chinese', nativeName: '简体中文', group: 'world', dir: 'ltr', hasFullUi: true },
  { code: 'ko', name: 'Korean', nativeName: '한국어', group: 'world', dir: 'ltr', hasFullUi: true },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', group: 'world', dir: 'ltr', hasFullUi: true },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', group: 'world', dir: 'ltr', hasFullUi: true },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'th', name: 'Thai', nativeName: 'ไทย', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'pl', name: 'Polish', nativeName: 'Polski', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی', group: 'world', dir: 'rtl', hasFullUi: false },
  { code: 'he', name: 'Hebrew', nativeName: 'עברית', group: 'world', dir: 'rtl', hasFullUi: false },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', group: 'world', dir: 'ltr', hasFullUi: false },
  { code: 'fil', name: 'Filipino', nativeName: 'Filipino', group: 'world', dir: 'ltr', hasFullUi: false },
];

export const ALL_LOCALE_DICTIONARIES: Record<string, Partial<TranslationDictionary>> = {
  en: EN_TRANSLATIONS,
  ...INDIAN_LOCALES,
  ...WORLD_LOCALES,
};

const LANGUAGE_MAP = new Map<string, LanguageOption>(
  LANGUAGE_OPTIONS.map((opt) => [opt.code, opt]),
);

export function normalizeLanguageCode(raw?: string | null): string {
  if (!raw) return 'en';
  const cleaned = raw.trim().toLowerCase().replace(/_/g, '-');
  if (LANGUAGE_MAP.has(cleaned)) return cleaned;
  const base = cleaned.split('-')[0];
  if (base && LANGUAGE_MAP.has(base)) return base;
  return 'en';
}

export function getLanguageOption(code: string): LanguageOption {
  const normalized = normalizeLanguageCode(code);
  return LANGUAGE_MAP.get(normalized) ?? LANGUAGE_OPTIONS[0];
}

export function filterLanguages(query: string): LanguageOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return LANGUAGE_OPTIONS;
  return LANGUAGE_OPTIONS.filter(
    (opt) =>
      opt.name.toLowerCase().includes(q) ||
      opt.nativeName.toLowerCase().includes(q) ||
      opt.code.toLowerCase().includes(q),
  );
}

export function getLanguageAiLabel(code: string): string {
  const opt = getLanguageOption(code);
  return opt.code === 'en' ? 'English' : `${opt.name} (${opt.nativeName})`;
}

export function hasStaticTranslation(code: string, key: TranslationKey): boolean {
  const normalized = normalizeLanguageCode(code);
  if (normalized === 'en') return true;
  return Boolean(ALL_LOCALE_DICTIONARIES[normalized]?.[key]);
}

export function resolveTranslation(
  code: string,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  const normalized = normalizeLanguageCode(code);
  const dict = ALL_LOCALE_DICTIONARIES[normalized];
  const template = dict?.[key] ?? EN_TRANSLATIONS[key];
  return interpolateTemplate(template, vars);
}
