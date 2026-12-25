import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  toIntlLocale,
  formatLocalizedNumber,
  formatLocalizedCurrencyInr,
  formatLocalizedDate,
  formatLocalizedDistanceKm,
} from './localeFormat.ts';
import { lookupDomainGlossary } from './domainGlossary.ts';

describe('localeFormat', () => {
  it('maps Indian and global language codes to Intl locales', () => {
    assert.equal(toIntlLocale('en'), 'en-IN');
    assert.equal(toIntlLocale('te'), 'te-IN');
    assert.equal(toIntlLocale('hi'), 'hi-IN');
    assert.equal(toIntlLocale('ur'), 'ur-IN');
    assert.equal(toIntlLocale('it'), 'it');
    assert.equal(toIntlLocale('fr'), 'fr');
  });

  it('formats numbers safely without mutating value', () => {
    const out = formatLocalizedNumber(123456, 'en');
    assert.equal(out, '1,23,456');
    assert.equal(formatLocalizedNumber(Number.NaN, 'te'), '0');
  });

  it('formats INR currency across locales', () => {
    const en = formatLocalizedCurrencyInr(12500, 'en');
    const te = formatLocalizedCurrencyInr(12500, 'te');
    assert.ok(en.includes('12,500'));
    assert.ok(te.includes('₹') || te.includes('INR'));
    assert.equal(formatLocalizedCurrencyInr(Number.POSITIVE_INFINITY, 'hi'), '₹0');
  });

  it('formats ISO date strings cleanly and handles invalid dates', () => {
    const teDate = formatLocalizedDate('2026-12-24', 'te', {
      month: 'short',
      day: 'numeric',
    });
    assert.ok(teDate.length > 0 && teDate !== '2026-12-24');
    assert.equal(formatLocalizedDate('not-a-date', 'te'), 'not-a-date');
    assert.equal(formatLocalizedDate('', 'te'), '');
  });

  it('formats distances with proper precision', () => {
    assert.equal(formatLocalizedDistanceKm(4.26, 'en'), '4.3 km');
    assert.equal(formatLocalizedDistanceKm(142.4, 'en'), '142 km');
  });
});

describe('lookupDomainGlossary', () => {
  it('returns instant Telugu glossary entries for photo labels and categories', () => {
    assert.equal(lookupDomainGlossary('te', 'Curated HD photograph'), 'ఎంపిక చేసిన HD ఫోటోగ్రాఫ్');
    assert.equal(lookupDomainGlossary('te', 'Heritage'), 'వారసత్వం');
    assert.equal(lookupDomainGlossary('te', 'Spiritual'), 'ఆధ్యాత్మికం');
    assert.equal(lookupDomainGlossary('te', 'Key attractions'), 'ప్రధాన ఆకర్షణలు');
  });

  it('returns instant Hindi glossary entries', () => {
    assert.equal(lookupDomainGlossary('hi', 'Curated HD photograph'), 'चयनित HD फ़ोटोग्राफ़');
    assert.equal(lookupDomainGlossary('hi', 'Heritage'), 'विरासत');
  });

  it('returns undefined for English or unknown strings', () => {
    assert.equal(lookupDomainGlossary('en', 'Heritage'), undefined);
    assert.equal(lookupDomainGlossary('te', 'Completely Unknown Phrase 123'), undefined);
  });
});
