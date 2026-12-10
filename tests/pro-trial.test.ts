/**
 * "Try Pro on staging" (plan P4 #2): a free site may publish Pro settings,
 * marked meta.proTrial; they must never run on a live domain.
 */
import { expect, test } from 'vitest';
import { applyPlanLimits, mergeConfig, parse, serialize, toPublishedConfig } from '@framer-cookie-consent/shared';

const proSettings = {
  behavior: { consentModel: 'auto' as const, showMode: 'by-region' as const },
  geo: { endpoint: 'https://geo.example.com' },
  analytics: { endpoint: 'https://collect.example.com' },
};

test('free without the trial: publish strips Pro, no marker', () => {
  const pub = toPublishedConfig(mergeConfig(proSettings));
  expect(pub.meta.proTrial).toBeUndefined();
  expect(pub.geo.endpoint).toBe('');
  expect(pub.behavior.consentModel).toBe('opt-in');
});

test('free trying Pro: publish keeps Pro, marked, licence block stripped', () => {
  const pub = toPublishedConfig(mergeConfig({ ...proSettings, license: { key: 'K', tryPro: true } }));
  expect(pub.meta.proTrial).toBe(true);
  expect(pub.geo.endpoint).toBe('https://geo.example.com');
  expect(pub.license.key).toBeNull();
  expect(pub.license.tryPro).toBe(false);
  // The marker survives the round trip the runtime does.
  expect(parse(serialize(pub)).meta.proTrial).toBe(true);
});

test('paid: publish keeps Pro, never marked', () => {
  const pub = toPublishedConfig(mergeConfig({ ...proSettings, license: { tier: 'pro', tryPro: true } }));
  expect(pub.meta.proTrial).toBeUndefined();
  expect(pub.geo.endpoint).toBe('https://geo.example.com');
});

test('a trial config cut to the free plan (what the runtime does off staging)', () => {
  const pub = toPublishedConfig(mergeConfig({ ...proSettings, license: { tryPro: true } }));
  const live = applyPlanLimits(pub);
  expect(live.geo.endpoint).toBe('');
  expect(live.analytics.endpoint).toBe('');
  expect(live.behavior.consentModel).toBe('opt-in');
});
