// @vitest-environment jsdom
/**
 * IAB TCF v2.3 engine (Tier B #7): TC string bit layout, purpose mapping,
 * __tcfapi commands, stub queue, listeners, and the config merge.
 */
import { afterEach, describe, expect, it } from 'vitest';

import { mergeConfig } from '@framer-cookie-consent/shared';
import { buildTcData, encodeTcString, installTcf, purposesFor, type TcfHandle } from '../runtime/src/tcf.ts';
import { emitConsentChange, onConsentChange, readConsent, writeConsent } from '../runtime/src/consent-state.ts';
import { loadTcf } from '../runtime/src/tcf-loader.ts';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const toBits = (seg: string) => [...seg].map((c) => ALPHA.indexOf(c).toString(2).padStart(6, '0')).join('');

/** A tiny reader over a bit string. */
function reader(bits: string) {
  let i = 0;
  return {
    int(w: number) {
      const v = parseInt(bits.slice(i, i + w), 2);
      i += w;
      return v;
    },
    bits(w: number) {
      const v = bits.slice(i, i + w);
      i += w;
      return v;
    },
    letters() {
      return String.fromCharCode(65 + this.int(6)) + String.fromCharCode(65 + this.int(6));
    },
  };
}

const tcf = mergeConfig({
  consentMode: { tcf: { enabled: true, cmpId: 300, cmpVersion: 2, vendorListVersion: 120, vendorIds: [10, 3, 3, 70000, 7], publisherCC: 'de' } },
}).consentMode.tcf!;

describe('tcf config merge', () => {
  it('is off by default and clamps/dedupes input', () => {
    expect(mergeConfig().consentMode.tcf?.enabled).toBe(false);
    expect(tcf.vendorIds).toEqual([3, 7, 10]);
    expect(tcf.publisherCC).toBe('DE');
    expect(mergeConfig({ consentMode: { tcf: { cmpId: 99999 } } }).consentMode.tcf?.cmpId).toBe(0);
  });
});

describe('TC string', () => {
  const when = Date.UTC(2026, 11, 10, 15, 30);
  const s = encodeTcString({ tcf, categories: { necessary: true, analytics: true, marketing: false }, language: 'fr', created: when, updated: when });
  const [core, disclosed, extra] = s.split('.');

  it('has a core and a disclosed-vendors segment, base64url', () => {
    expect(extra).toBeUndefined();
    expect(s).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  });

  it('core fields decode to what was configured', () => {
    const r = reader(toBits(core!));
    expect(r.int(6)).toBe(2);
    const day = Math.round(Date.UTC(2026, 11, 10) / 100);
    expect(r.int(36)).toBe(day); // created, rounded to the day
    expect(r.int(36)).toBe(day);
    expect(r.int(12)).toBe(300);
    expect(r.int(12)).toBe(2);
    expect(r.int(6)).toBe(1);
    expect(r.letters()).toBe('FR');
    expect(r.int(12)).toBe(120);
    expect(r.int(6)).toBe(5);
    expect(r.bits(2)).toBe('10'); // service specific, standard texts
    expect(r.int(12)).toBe(0);
    // analytics → 1, 8, 9, 10
    expect(r.bits(24)).toBe('100000011100000000000000');
    expect(r.int(24)).toBe(0); // no LI
    expect(r.bits(1)).toBe('0');
    expect(r.letters()).toBe('DE');
    expect(r.int(16)).toBe(10); // max vendor id
    expect(r.bits(1)).toBe('0'); // bitfield
    expect(r.bits(10)).toBe('0010001001'); // vendors 3, 7, 10 consented
    expect(r.int(16)).toBe(10);
    expect(r.bits(1)).toBe('0');
    expect(r.bits(10)).toBe('0000000000'); // no vendor LI
    expect(r.int(12)).toBe(0);
  });

  it('disclosed vendors segment lists every configured vendor', () => {
    const r = reader(toBits(disclosed!));
    expect(r.int(3)).toBe(1);
    expect(r.int(16)).toBe(10);
    expect(r.bits(1)).toBe('0');
    expect(r.bits(10)).toBe('0010001001');
  });

  it('rejecting everything clears purposes and vendor consents', () => {
    const d = buildTcData({ tcf, categories: { necessary: true }, language: 'en', created: when, updated: when }, true, 'useractioncomplete');
    expect(Object.values(d.purpose.consents).some(Boolean)).toBe(false);
    expect(d.vendor.consents).toEqual({ 3: false, 7: false, 10: false });
    expect(d.vendor.disclosedVendors).toEqual({ 3: true, 7: true, 10: true });
  });

  it('maps categories to purposes', () => {
    expect([...purposesFor({ marketing: true })].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 7]);
    expect([...purposesFor({ preferences: true })].sort((a, b) => a - b)).toEqual([1, 5, 6, 11]);
    expect(purposesFor({ necessary: true }).size).toBe(0);
  });
});

describe('__tcfapi', () => {
  let h: TcfHandle | null = null;
  afterEach(() => {
    h?.uninstall();
    h = null;
    document.cookie = 'euconsent-v2=; Max-Age=0; Path=/';
    localStorage.clear();
  });

  const config = mergeConfig({ consentMode: { tcf: { enabled: true, cmpId: 300, vendorListVersion: 120, vendorIds: [5] } } });
  const call = (cmd: string, param?: unknown) =>
    new Promise<[unknown, boolean]>((res) => window.__tcfapi!(cmd, 2, (d, ok) => res([d, ok]), param));

  it('is not installed when TCF is off', () => {
    expect(installTcf(mergeConfig(), 'en')).toBeNull();
    expect(window.__tcfapi).toBeUndefined();
  });

  it('drains a stub queue, answers ping and getTCData, and adds the locator frame', async () => {
    const got: unknown[] = [];
    (window as unknown as { __tcfapi: { a: unknown[][] } }).__tcfapi = { a: [['ping', 2, (d: unknown) => got.push(d)]] } as never;
    h = installTcf(config, 'en');
    expect(got[0]).toMatchObject({ cmpLoaded: true, apiVersion: '2.3', cmpId: 300 });
    h!.setGdprApplies(true);
    const [d, ok] = await call('getTCData');
    expect(ok).toBe(true);
    expect(d).toMatchObject({ gdprApplies: true, tcString: '', cmpStatus: 'loaded' });
    expect(document.querySelector('iframe[name="__tcfapiLocator"]')).not.toBeNull();
    expect((await call('nope'))[1]).toBe(false);
  });

  it('listeners hear the decision, and the cookie is written', async () => {
    h = installTcf(config, 'en');
    const events: { eventStatus: string; tcString: string; listenerId: number }[] = [];
    window.__tcfapi!('addEventListener', 2, (d) => events.push(d as never));
    emitConsentChange(writeConsent(config, { analytics: false, marketing: true }, undefined, 'accept-all'));
    const last = events[events.length - 1]!;
    expect(last.eventStatus).toBe('useractioncomplete');
    expect(last.tcString).toMatch(/\./);
    expect(document.cookie).toContain('euconsent-v2=');
    const [removed] = await call('removeEventListener', last.listenerId);
    expect(removed).toBe(true);
  });
});

describe('TCF loader (engine ships as dist/tcf.min.js)', () => {
  let h: TcfHandle | null = null;
  afterEach(() => {
    h?.uninstall();
    h = null;
    delete window.__tcfapi;
    delete window.__consentfulTcf;
    document.querySelectorAll('iframe[name="__tcfapiLocator"], script[src$="tcf.min.js"]').forEach((n) => n.remove());
    document.cookie = 'euconsent-v2=; Max-Age=0; Path=/';
    localStorage.clear();
  });

  const config = mergeConfig({ consentMode: { tcf: { enabled: true, cmpId: 300, vendorIds: [5] } } });
  const state = () => readConsent(config);

  it('does nothing when TCF is off', () => {
    expect(loadTcf(mergeConfig(), 'en', state, onConsentChange, 'https://cdn.test/tcf.min.js')).toBeNull();
    expect(window.__tcfapi).toBeUndefined();
    expect(document.querySelector('script[src$="tcf.min.js"]')).toBeNull();
  });

  it('stubs __tcfapi, loads the engine file, then replays queued calls and buffered signals', () => {
    h = loadTcf(config, 'en', state, onConsentChange, 'https://cdn.test/tcf.min.js');
    const pings: unknown[] = [];
    window.__tcfapi!('ping', 2, (d) => pings.push(d));
    expect(pings[0]).toMatchObject({ cmpLoaded: false, cmpStatus: 'stub' });
    const early: unknown[] = [];
    window.__tcfapi!('getTCData', 2, (d) => early.push(d));
    expect(early).toHaveLength(0);
    h!.setGdprApplies(true);
    expect(document.querySelector('iframe[name="__tcfapiLocator"]')).not.toBeNull();

    const script = document.querySelector<HTMLScriptElement>('script[src="https://cdn.test/tcf.min.js"]');
    expect(script).not.toBeNull();
    window.__consentfulTcf = installTcf;
    script!.onload!(new Event('load'));

    expect(early[0]).toMatchObject({ cmpStatus: 'loaded', cmpId: 300 });
    const after: unknown[] = [];
    window.__tcfapi!('getTCData', 2, (d) => after.push(d));
    expect(after[0]).toMatchObject({ gdprApplies: true });
    expect(document.querySelectorAll('iframe[name="__tcfapiLocator"]')).toHaveLength(1);
  });

  it('hears consent through the runtime subscription', () => {
    window.__consentfulTcf = installTcf;
    h = loadTcf(config, 'en', state, onConsentChange, 'https://cdn.test/tcf.min.js');
    emitConsentChange(writeConsent(config, { analytics: true, marketing: true }, undefined, 'accept-all'));
    expect(h!.tcString()).toMatch(/\./);
    expect(document.cookie).toContain('euconsent-v2=');
  });
});
