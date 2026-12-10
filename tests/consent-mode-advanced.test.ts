/**
 * Tier B #10: advanced Consent Mode, server-side GTM URL, GTM dataLayer event.
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';

import { mergeConfig, normalizeServerContainerUrl } from '@framer-cookie-consent/shared';
import { gtagInitScript, gtagLoaderUrl, updateConsent } from '../runtime/src/consent-mode.ts';

test('normalizeServerContainerUrl keeps https origins only', () => {
  assert.equal(normalizeServerContainerUrl('https://sgtm.example.com/path?x=1'), 'https://sgtm.example.com');
  assert.equal(normalizeServerContainerUrl('http://sgtm.example.com'), null);
  assert.equal(normalizeServerContainerUrl('javascript:alert(1)'), null);
  assert.equal(normalizeServerContainerUrl('https://user:pw@sgtm.example.com'), null);
  assert.equal(normalizeServerContainerUrl(''), null);
});

test('consent mode implementation defaults to basic and merges', () => {
  assert.equal(mergeConfig({}).consentMode.implementation, 'basic');
  assert.equal(mergeConfig({ consentMode: { implementation: 'advanced' } }).consentMode.implementation, 'advanced');
  assert.equal(mergeConfig({ consentMode: { implementation: 'bogus' as never } }).consentMode.implementation, 'basic');
});

test('gtag loader + init use the tagging server when set', () => {
  assert.equal(gtagLoaderUrl('G-ABC', null), 'https://www.googletagmanager.com/gtag/js?id=G-ABC');
  assert.equal(gtagLoaderUrl('G-ABC', 'https://sgtm.example.com'), 'https://sgtm.example.com/gtag/js?id=G-ABC');
  assert.match(gtagInitScript('G-ABC', 'https://sgtm.example.com'), /server_container_url":"https:\/\/sgtm\.example\.com"/);
  assert.doesNotMatch(gtagInitScript('G-ABC', null), /server_container_url/);
});

test('consent update also pushes a consentful_consent_update event for GTM', () => {
  const g = globalThis as Record<string, unknown>;
  g.window = { dispatchEvent: () => true };
  const config = mergeConfig({});
  updateConsent(config, { version: '1', timestamp: Date.now(), categories: { necessary: true, analytics: true } } as never);
  const dl = (g.window as { dataLayer: unknown[] }).dataLayer;
  const ev = dl.find((e) => (e as { event?: string }).event === 'consentful_consent_update') as Record<string, unknown>;
  assert.ok(ev);
  assert.equal(ev['analytics_storage'], 'granted');
  assert.equal(ev['ad_storage'], 'denied');
});
