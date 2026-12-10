/**
 * Loads the IAB TCF engine (`dist/tcf.min.js`) only on sites that switch TCF on.
 *
 * Ad tags may call `__tcfapi` before the engine arrives, so this installs the
 * standard CMP stub at once: `ping` answers with `cmpLoaded: false`, every other
 * call (direct, or cross-frame through the `__tcfapiLocator` iframe) is queued
 * in `__tcfapi.a`, and the engine drains that queue when it installs. The
 * returned handle buffers region / banner signals until then.
 */
import type { CookieConsentConfig } from '@framer-cookie-consent/shared';
import type { ConsentState, onConsentChange } from './consent-state.ts';
import type { TcfApi, TcfHandle } from './tcf.ts';
import { runtimeAssetUrl } from './locale-loader.ts';

type Install = (
  config: CookieConsentConfig,
  language: string,
  getState: () => ConsentState | null,
  subscribe: typeof onConsentChange,
) => TcfHandle | null;

declare global {
  interface Window {
    __consentfulTcf?: Install;
  }
}

/** Stub + loader. Returns null when TCF is off. `src` is overridable for tests. */
export function loadTcf(
  config: CookieConsentConfig,
  language: string,
  getState: () => ConsentState | null,
  subscribe: typeof onConsentChange,
  src: string = runtimeAssetUrl('tcf.min.js'),
): TcfHandle | null {
  if (!config.consentMode.tcf?.enabled || typeof window === 'undefined' || typeof document === 'undefined') return null;

  // 1. Stub (unless a page-level stub is already queueing calls).
  let api = window.__tcfapi;
  if (typeof api !== 'function') {
    const queue: unknown[][] = [];
    const stub: TcfApi = (command, version, callback, parameter) => {
      if (command === 'ping') {
        if (typeof callback === 'function') callback({ gdprApplies: undefined, cmpLoaded: false, cmpStatus: 'stub', apiVersion: '2.3' }, true);
        return;
      }
      queue.push([command, version, callback, parameter]);
    };
    stub.a = queue;
    window.__tcfapi = api = stub;
  }
  if (!window.frames || !(window.frames as unknown as Record<string, unknown>)['__tcfapiLocator']) {
    const f = document.createElement('iframe');
    f.name = '__tcfapiLocator';
    f.style.display = 'none';
    f.setAttribute('aria-hidden', 'true');
    f.setAttribute('title', 'TCF locator');
    (document.body ?? document.documentElement).appendChild(f);
  }
  // Cross-frame calls before the engine loads: queue them with a reply that posts back.
  const onMessage = (e: MessageEvent) => {
    let msg: unknown = e.data;
    if (typeof msg === 'string') {
      try {
        msg = JSON.parse(msg);
      } catch {
        return;
      }
    }
    const call = (msg as { __tcfapiCall?: { command: string; version: number; parameter?: unknown; callId: unknown } } | null)?.__tcfapiCall;
    if (!call || !e.source) return;
    const reply = (returnValue: unknown, success: boolean) => {
      const out = { __tcfapiReturn: { returnValue, success, callId: call.callId } };
      try {
        (e.source as WindowProxy).postMessage(typeof e.data === 'string' ? JSON.stringify(out) : out, '*');
      } catch {
        /* ignore */
      }
    };
    window.__tcfapi?.(call.command, call.version, reply, call.parameter);
  };
  window.addEventListener('message', onMessage);

  // 2. Buffer signals until the engine is in.
  let real: TcfHandle | null = null;
  let gdpr: boolean | undefined;
  let shown = false;
  let removed = false;

  const install = () => {
    window.removeEventListener('message', onMessage);
    const fn = window.__consentfulTcf;
    if (removed || typeof fn !== 'function') return;
    real = fn(config, language, getState, subscribe);
    if (!real) return;
    if (gdpr !== undefined) real.setGdprApplies(gdpr);
    if (shown) real.uiShown();
  };

  if (typeof window.__consentfulTcf === 'function') install();
  else if (src) {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = install;
    s.onerror = () => window.removeEventListener('message', onMessage);
    (document.head ?? document.documentElement).appendChild(s);
  }

  return {
    setGdprApplies(applies) {
      gdpr = applies;
      real?.setGdprApplies(applies);
    },
    uiShown() {
      shown = true;
      real?.uiShown();
    },
    tcString: () => real?.tcString() ?? '',
    uninstall() {
      removed = true;
      window.removeEventListener('message', onMessage);
      real?.uninstall();
    },
  };
}
