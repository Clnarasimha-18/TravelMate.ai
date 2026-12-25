import test from 'node:test';
import assert from 'node:assert/strict';
import { EN_TRANSLATIONS, type TranslationKey } from './en';
import {
  ALL_LOCALE_DICTIONARIES,
  LANGUAGE_OPTIONS,
  filterLanguages,
  getLanguageAiLabel,
  getLanguageOption,
  normalizeLanguageCode,
  resolveTranslation,
} from './languages';

test('LANGUAGE_OPTIONS contains 45 unique languages covering all 22 Indian scheduled languages + English and 22 world languages', () => {
  assert.equal(LANGUAGE_OPTIONS.length, 45);
  const codes = new Set(LANGUAGE_OPTIONS.map((l) => l.code));
  assert.equal(codes.size, 45);

  const indianCount = LANGUAGE_OPTIONS.filter((l) => l.group === 'indian').length;
  const worldCount = LANGUAGE_OPTIONS.filter((l) => l.group === 'world').length;
  assert.equal(indianCount, 23);
  assert.equal(worldCount, 22);

  for (const lang of LANGUAGE_OPTIONS) {
    assert.ok(lang.dir === 'ltr' || lang.dir === 'rtl');
    assert.ok(lang.name.length > 0 && lang.nativeName.length > 0);
  }
});

test('every language marked hasFullUi covers every key in EN_TRANSLATIONS', () => {
  const requiredKeys = Object.keys(EN_TRANSLATIONS) as TranslationKey[];
  const fullUiLangs = LANGUAGE_OPTIONS.filter((l) => l.hasFullUi);
  assert.ok(fullUiLangs.length >= 21);

  for (const lang of fullUiLangs) {
    const dict = ALL_LOCALE_DICTIONARIES[lang.code];
    assert.ok(dict, `Missing dictionary for ${lang.code}`);
    for (const key of requiredKeys) {
      assert.ok(
        typeof dict[key] === 'string' && dict[key]!.trim().length > 0,
        `Missing key "${key}" in locale "${lang.code}"`,
      );
    }
  }
});

test('normalizeLanguageCode maps BCP-47 tags and falls back to en', () => {
  assert.equal(normalizeLanguageCode('te-IN'), 'te');
  assert.equal(normalizeLanguageCode('hi_IN'), 'hi');
  assert.equal(normalizeLanguageCode('JA-jp'), 'ja');
  assert.equal(normalizeLanguageCode('ur'), 'ur');
  assert.equal(normalizeLanguageCode('xx-UNKNOWN'), 'en');
  assert.equal(normalizeLanguageCode(null), 'en');
});

test('filterLanguages matches native script, English name, and ISO code', () => {
  assert.ok(filterLanguages('తెలుగు').some((l) => l.code === 'te'));
  assert.ok(filterLanguages('japanese').some((l) => l.code === 'ja'));
  assert.ok(filterLanguages('ur').some((l) => l.code === 'ur' && l.dir === 'rtl'));
  assert.equal(filterLanguages('zzznonexistent').length, 0);
});

test('resolveTranslation translates, interpolates variables, and falls back to English for AI-only locales', () => {
  assert.equal(resolveTranslation('te', 'home'), 'హోమ్');
  assert.equal(resolveTranslation('hi', 'destinationsIndexed', { count: 348 }), '348 स्थल सूचीबद्ध');
  assert.equal(resolveTranslation('as', 'home'), 'Home');
  assert.equal(getLanguageOption('ur').dir, 'rtl');
  assert.equal(getLanguageAiLabel('en'), 'English');
  assert.equal(getLanguageAiLabel('te'), 'Telugu (తెలుగు)');
});
