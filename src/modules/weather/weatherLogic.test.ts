import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeWmoCode,
  formatFreshness,
  summarizeForecast,
} from './weatherLogic';
import type { WeatherDailyForecast } from '../../types/domain';

test('describeWmoCode maps standard Open-Meteo WMO codes cleanly', () => {
  assert.deepEqual(describeWmoCode(0), { label: 'Clear sky', category: 'clear' });
  assert.deepEqual(describeWmoCode(2), { label: 'Partly cloudy', category: 'cloudy' });
  assert.deepEqual(describeWmoCode(45), { label: 'Foggy', category: 'fog' });
  assert.deepEqual(describeWmoCode(63), { label: 'Rain showers', category: 'rain' });
  assert.deepEqual(describeWmoCode(73), { label: 'Snowfall', category: 'snow' });
  assert.deepEqual(describeWmoCode(95), { label: 'Thunderstorm', category: 'storm' });
  assert.equal(describeWmoCode(999).category, 'cloudy');
});

test('formatFreshness computes relative update labels accurately', () => {
  const now = Date.parse('2026-12-23T12:00:00.000Z');
  assert.equal(formatFreshness('2026-12-23T11:59:45.000Z', now), 'Updated just now');
  assert.equal(formatFreshness('2026-12-23T11:59:00.000Z', now), 'Updated 1 min ago');
  assert.equal(formatFreshness('2026-12-23T11:48:00.000Z', now), 'Updated 12 min ago');
  assert.equal(formatFreshness('2026-12-23T10:00:00.000Z', now), 'Updated 2 hr ago');
});

test('summarizeForecast highlights rain, heat, and cool packing advice from real data', () => {
  const rainy: WeatherDailyForecast[] = [
    { date: '2026-12-24', tempMaxC: 28, tempMinC: 22, precipitationProbabilityMax: 70, weatherCode: 63, conditionLabel: 'Rain showers' },
    { date: '2026-12-25', tempMaxC: 27, tempMinC: 21, precipitationProbabilityMax: 80, weatherCode: 65, conditionLabel: 'Heavy rain' },
    { date: '2026-12-26', tempMaxC: 29, tempMinC: 22, precipitationProbabilityMax: 55, weatherCode: 80, conditionLabel: 'Passing showers' },
  ];
  const rSum = summarizeForecast(rainy);
  assert.equal(rSum.rainyDays, 3);
  assert.match(rSum.tip, /rain protection/i);

  const cold: WeatherDailyForecast[] = [
    { date: '2026-12-24', tempMaxC: 16, tempMinC: 6, precipitationProbabilityMax: 10, weatherCode: 1, conditionLabel: 'Mainly clear' },
  ];
  assert.match(summarizeForecast(cold).tip, /warm layers/i);

  const hot: WeatherDailyForecast[] = [
    { date: '2026-05-10', tempMaxC: 39, tempMinC: 27, precipitationProbabilityMax: 5, weatherCode: 0, conditionLabel: 'Clear sky' },
  ];
  assert.match(summarizeForecast(hot).tip, /hydration/i);
});
