/**
 * Cloud consent log (plan P3 #5): the runtime sends each receipt to
 * `receipts.endpoint` as text/plain, only when the endpoint is set; the editor
 * switch maps to that endpoint.
 */
import { afterEach, expect, test } from 'vitest';
import { CONSENT_LOG_URL, mergeConfig } from '@framer-cookie-consent/shared';
import { installReceiptLog } from '../runtime/src/analytics.ts';
import { emitConsentChange, type ConsentState } from '../runtime/src/consent-state.ts';

const g = globalThis as Record<string, unknown>;
const navDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
let unsub: () => void = () => {};

function stubBrowser(sent: { url: string; type: string }[]) {
  g.window = { dispatchEvent: () => true };
  Object.defineProperty(globalThis, 'navigator', {
    value: { sendBeacon: (url: string, body: Blob) => (sent.push({ url, type: body.type }), true) },
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  unsub();
  if (navDesc) Object.defineProperty(globalThis, 'navigator', navDesc);
  delete g.window;
});

const decision = (withReceipt: boolean): ConsentState =>
  ({
    version: '1',
    timestamp: Date.now(),
    categories: { necessary: true, analytics: true },
    ...(withReceipt ? { receipt: { id: 'r1', proof: 'p' } } : {}),
  }) as unknown as ConsentState;

test('sends receipts as text/plain to the configured endpoint', () => {
  const sent: { url: string; type: string }[] = [];
  stubBrowser(sent);
  unsub = installReceiptLog(mergeConfig({ receipts: { enabled: true, endpoint: CONSENT_LOG_URL } }));
  emitConsentChange(decision(true));
  emitConsentChange(decision(false)); // no receipt → nothing sent
  expect(sent).toHaveLength(1);
  expect(sent[0]!.url).toBe(CONSENT_LOG_URL);
  expect(sent[0]!.type).toMatch(/^text\/plain/);
});

test('no endpoint (default) or receipts off → no network', () => {
  const sent: { url: string; type: string }[] = [];
  stubBrowser(sent);
  unsub = installReceiptLog(mergeConfig());
  emitConsentChange(decision(true));
  unsub();
  unsub = installReceiptLog(mergeConfig({ receipts: { enabled: false, endpoint: CONSENT_LOG_URL } }));
  emitConsentChange(decision(true));
  expect(sent).toHaveLength(0);
});

test('the consent-log URL lives on the portal', () => {
  expect(CONSENT_LOG_URL).toMatch(/^https:\/\/.+\/v1\/consent-log$/);
});
