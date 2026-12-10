/**
 * IAB TCF v2.3 engine (Tier B #7, C5). Off unless `consentMode.tcf.enabled`.
 *
 * - Encodes the TC string: core segment + the Disclosed Vendors segment
 *   (mandatory since TCF v2.3), base64url without padding.
 * - Exposes `window.__tcfapi` (ping, getTCData, addEventListener,
 *   removeEventListener), drains calls queued by a stub, and answers
 *   cross-frame calls through the `__tcfapiLocator` iframe + postMessage.
 * - Writes the string to the `euconsent-v2` first-party cookie.
 *
 * The banner's categories map to TCF purposes (see {@link purposesFor}); no
 * legitimate interest is ever claimed. Vendors listed in the config are
 * disclosed, and get consent when analytics or marketing is granted.
 *
 * Ad vendors only honour strings from an IAB-registered CMP id. With
 * `cmpId: 0` the engine still runs (for testing) and warns once.
 */
import type { CookieConsentConfig, TcfConfig } from '@framer-cookie-consent/shared';
import { readConsent, onConsentChange, type ConsentState } from './consent-state.ts';

export const TCF_API_VERSION = '2.3';
export const TCF_COOKIE = 'euconsent-v2';

/* -------------------------------------------------------------------------- */
/* Purpose mapping                                                            */
/* -------------------------------------------------------------------------- */

/** TCF purposes 1-11 granted by a category decision. */
export function purposesFor(categories: Record<string, boolean>): Set<number> {
  const out = new Set<number>();
  const marketing = categories['marketing'] === true;
  const analytics = categories['analytics'] === true;
  const preferences = categories['preferences'] === true;
  if (marketing || analytics || preferences) out.add(1); // store/access information on a device
  if (marketing) [2, 3, 4, 7].forEach((p) => out.add(p)); // ads: basic, profile, personalised, measurement
  if (preferences) [5, 6, 11].forEach((p) => out.add(p)); // content profile, personalised content, limited data for content
  if (analytics) [8, 9, 10].forEach((p) => out.add(p)); // content measurement, market research, product development
  return out;
}

/** Vendors get consent when the visitor allowed analytics or marketing. */
export function vendorConsentFor(categories: Record<string, boolean>): boolean {
  return categories['marketing'] === true || categories['analytics'] === true;
}

/* -------------------------------------------------------------------------- */
/* Bit writer + TC string                                                     */
/* -------------------------------------------------------------------------- */

class Bits {
  private s = '';
  int(value: number, width: number): this {
    const v = Math.max(0, Math.floor(value));
    // Numbers above 2^31 (36-bit timestamps): build the binary string by division.
    let b = '';
    let n = v;
    for (let i = 0; i < width; i++) {
      b = (n % 2) + b;
      n = Math.floor(n / 2);
    }
    this.s += b;
    return this;
  }
  bool(v: boolean): this {
    this.s += v ? '1' : '0';
    return this;
  }
  /** Bits for ids 1..max, set when in `on`. */
  field(max: number, on: (id: number) => boolean): this {
    for (let i = 1; i <= max; i++) this.s += on(i) ? '1' : '0';
    return this;
  }
  letters(code: string): this {
    const c = (code.toUpperCase() + 'AA').slice(0, 2);
    return this.int(c.charCodeAt(0) - 65, 6).int(c.charCodeAt(1) - 65, 6);
  }
  toBase64Url(): string {
    const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let bits = this.s;
    while (bits.length % 6) bits += '0';
    let out = '';
    for (let i = 0; i < bits.length; i += 6) out += ALPHA[parseInt(bits.slice(i, i + 6), 2)];
    return out;
  }
}

/** A vendor section (consents or LI): bitfield form, which is always valid. */
function vendorSection(b: Bits, ids: readonly number[], on: (id: number) => boolean): void {
  const max = ids.length ? ids[ids.length - 1]! : 0;
  b.int(max, 16).bool(false).field(max, on);
}

export interface TcInput {
  tcf: TcfConfig;
  /** Category decision, or null when the visitor hasn't decided yet. */
  categories: Record<string, boolean> | null;
  /** Two-letter banner language. */
  language: string;
  /** When the decision was made (ms). Rounded to the day, as TCF asks. */
  created: number;
  updated: number;
}

/** Deciseconds at 00:00 UTC of the day `ms` falls on. */
function dayDeciseconds(ms: number): number {
  const d = new Date(ms);
  return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 100);
}

/** Encode the TC string (core + disclosed vendors). */
export function encodeTcString(input: TcInput): string {
  const { tcf } = input;
  const cats = input.categories ?? {};
  const purposes = purposesFor(cats);
  const vendorsOn = vendorConsentFor(cats);
  const ids = [...tcf.vendorIds].sort((a, b) => a - b);
  const listed = new Set(ids);
  const lang = /^[a-z]{2}/i.test(input.language) ? input.language.slice(0, 2) : 'EN';

  const core = new Bits()
    .int(2, 6) // Version
    .int(dayDeciseconds(input.created), 36)
    .int(dayDeciseconds(input.updated), 36)
    .int(tcf.cmpId, 12)
    .int(tcf.cmpVersion, 12)
    .int(1, 6) // ConsentScreen
    .letters(lang)
    .int(tcf.vendorListVersion, 12)
    .int(tcf.tcfPolicyVersion, 6)
    .bool(true) // IsServiceSpecific: this site's own consent, never global
    .bool(false) // UseNonStandardTexts
    .int(0, 12) // SpecialFeatureOptIns: none
    .field(24, (p) => purposes.has(p)) // PurposesConsent
    .int(0, 24) // PurposesLITransparency: no legitimate interest claimed
    .bool(false) // PurposeOneTreatment
    .letters(tcf.publisherCC);
  vendorSection(core, ids, (id) => vendorsOn && listed.has(id)); // vendor consents
  vendorSection(core, ids, () => false); // vendor legitimate interests: none
  core.int(0, 12); // NumPubRestrictions

  const disclosed = new Bits().int(1, 3); // SegmentType 1 = Disclosed Vendors
  vendorSection(disclosed, ids, (id) => listed.has(id));

  return `${core.toBase64Url()}.${disclosed.toBase64Url()}`;
}

/* -------------------------------------------------------------------------- */
/* TCData                                                                     */
/* -------------------------------------------------------------------------- */

type BoolMap = Record<string, boolean>;

export interface TcData {
  tcString: string;
  tcfPolicyVersion: number;
  cmpId: number;
  cmpVersion: number;
  gdprApplies: boolean | undefined;
  eventStatus: 'tcloaded' | 'cmpuishown' | 'useractioncomplete';
  cmpStatus: 'loaded';
  listenerId?: number;
  isServiceSpecific: true;
  useNonStandardTexts: false;
  publisherCC: string;
  purposeOneTreatment: false;
  purpose: { consents: BoolMap; legitimateInterests: BoolMap };
  vendor: { consents: BoolMap; legitimateInterests: BoolMap; disclosedVendors: BoolMap };
  specialFeatureOptins: BoolMap;
  publisher: {
    consents: BoolMap;
    legitimateInterests: BoolMap;
    customPurpose: { consents: BoolMap; legitimateInterests: BoolMap };
    restrictions: Record<string, unknown>;
  };
}

export function buildTcData(
  input: TcInput,
  gdprApplies: boolean | undefined,
  eventStatus: TcData['eventStatus'],
): TcData {
  const cats = input.categories ?? {};
  const purposes = purposesFor(cats);
  const vendorsOn = vendorConsentFor(cats);
  const purposeConsents: BoolMap = {};
  for (let p = 1; p <= 11; p++) purposeConsents[p] = purposes.has(p);
  const vConsents: BoolMap = {};
  const disclosed: BoolMap = {};
  for (const id of input.tcf.vendorIds) {
    vConsents[id] = vendorsOn;
    disclosed[id] = true;
  }
  return {
    // No string until the visitor decides: vendors wait for useractioncomplete.
    tcString: input.categories ? encodeTcString(input) : '',
    tcfPolicyVersion: input.tcf.tcfPolicyVersion,
    cmpId: input.tcf.cmpId,
    cmpVersion: input.tcf.cmpVersion,
    gdprApplies,
    eventStatus,
    cmpStatus: 'loaded',
    isServiceSpecific: true,
    useNonStandardTexts: false,
    publisherCC: input.tcf.publisherCC,
    purposeOneTreatment: false,
    purpose: { consents: purposeConsents, legitimateInterests: {} },
    vendor: { consents: vConsents, legitimateInterests: {}, disclosedVendors: disclosed },
    specialFeatureOptins: {},
    publisher: { consents: {}, legitimateInterests: {}, customPurpose: { consents: {}, legitimateInterests: {} }, restrictions: {} },
  };
}

/* -------------------------------------------------------------------------- */
/* __tcfapi                                                                   */
/* -------------------------------------------------------------------------- */

type Callback = (data: unknown, success: boolean) => void;
export type TcfApi = ((command: string, version: number, callback: Callback, parameter?: unknown) => void) & { a?: unknown[][] };

declare global {
  interface Window {
    __tcfapi?: TcfApi;
  }
}

export interface TcfHandle {
  /** Region resolved: GDPR applies (EU/EEA/UK) or not. */
  setGdprApplies(applies: boolean): void;
  /** The banner opened (cmpuishown to listeners). */
  uiShown(): void;
  /** Current TC string ('' before a decision). */
  tcString(): string;
  uninstall(): void;
}

function writeCookie(value: string, days: number): void {
  try {
    const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${TCF_COOKIE}=${value}; Max-Age=${Math.max(1, days) * 86400}; Path=/; SameSite=Lax${secure}`;
  } catch {
    /* ignore */
  }
}

function addLocatorFrame(): HTMLIFrameElement | null {
  if (typeof document === 'undefined' || window.frames && (window.frames as unknown as Record<string, unknown>)['__tcfapiLocator']) return null;
  const f = document.createElement('iframe');
  f.name = '__tcfapiLocator';
  f.style.display = 'none';
  f.setAttribute('aria-hidden', 'true');
  f.setAttribute('title', 'TCF locator');
  (document.body ?? document.documentElement).appendChild(f);
  return f;
}

let warned = false;

/**
 * Install the TCF API. Returns null when TCF is off. `language` is the banner
 * language; `getState` reads the stored decision (defaults to readConsent);
 * `subscribe` hears consent changes. The runtime passes its own two, because
 * this engine ships as a separate file (`dist/tcf.min.js`, see tcf-loader.ts)
 * with its own copy of the consent-state module.
 */
export function installTcf(
  config: CookieConsentConfig,
  language: string,
  getState: () => ConsentState | null = () => readConsent(config),
  subscribe: typeof onConsentChange = onConsentChange,
): TcfHandle | null {
  const tcf = config.consentMode.tcf;
  if (!tcf?.enabled || typeof window === 'undefined') return null;
  if (tcf.cmpId === 0 && !warned) {
    warned = true;
    console.warn('[consentful] TCF is on with cmpId 0: vendors ignore TC strings until the CMP is IAB-registered.');
  }

  let gdprApplies: boolean | undefined = undefined;
  let lastStatus: TcData['eventStatus'] = 'tcloaded';
  const listeners = new Map<number, Callback>();
  let nextId = 1;

  const input = (): TcInput => {
    const s = getState();
    return {
      tcf,
      categories: s ? s.categories : null,
      language,
      created: s?.timestamp ?? Date.now(),
      updated: s?.timestamp ?? Date.now(),
    };
  };
  const data = (status = lastStatus, listenerId?: number): TcData => {
    const d = buildTcData(input(), gdprApplies, status);
    return listenerId === undefined ? d : { ...d, listenerId };
  };
  const notify = (status: TcData['eventStatus']) => {
    lastStatus = status;
    listeners.forEach((cb, id) => {
      try {
        cb(data(status, id), true);
      } catch {
        /* a vendor's callback must never break the page */
      }
    });
  };

  const api: TcfApi = (command, version, callback, parameter) => {
    if (typeof callback !== 'function') return;
    if (version !== undefined && version !== null && Number(version) !== 2) {
      callback(null, false);
      return;
    }
    switch (command) {
      case 'ping':
        callback(
          {
            gdprApplies,
            cmpLoaded: true,
            cmpStatus: 'loaded',
            displayStatus: lastStatus === 'cmpuishown' ? 'visible' : 'hidden',
            apiVersion: TCF_API_VERSION,
            cmpVersion: tcf.cmpVersion,
            cmpId: tcf.cmpId,
            gvlVersion: tcf.vendorListVersion,
            tcfPolicyVersion: tcf.tcfPolicyVersion,
          },
          true,
        );
        return;
      case 'getTCData': {
        const d = data();
        if (Array.isArray(parameter)) {
          const want = new Set(parameter.map(String));
          d.vendor.consents = Object.fromEntries(Object.entries(d.vendor.consents).filter(([id]) => want.has(id)));
        }
        callback(d, true);
        return;
      }
      case 'addEventListener': {
        const id = nextId++;
        listeners.set(id, callback);
        callback(data(lastStatus, id), true);
        return;
      }
      case 'removeEventListener':
        callback(listeners.delete(Number(parameter)), true);
        return;
      default:
        callback(null, false);
    }
  };

  // Calls a stub queued before we loaded (window.__tcfapi.a = [[cmd, v, cb, p], …]).
  const queued = window.__tcfapi?.a;
  window.__tcfapi = api;
  if (Array.isArray(queued)) for (const args of queued) api(...(args as Parameters<TcfApi>));

  // Cross-frame: vendors in iframes post {__tcfapiCall:{command,version,parameter,callId}}.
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
    api(call.command, call.version, reply, call.parameter);
  };
  window.addEventListener('message', onMessage);
  const locator = addLocatorFrame();

  const existing = getState();
  if (existing) writeCookie(encodeTcString(input()), config.behavior.consentExpiryDays);
  const off = subscribe(() => {
    writeCookie(encodeTcString(input()), config.behavior.consentExpiryDays);
    notify('useractioncomplete');
  });

  return {
    setGdprApplies(applies) {
      if (gdprApplies === applies) return;
      gdprApplies = applies;
      notify(lastStatus);
    },
    uiShown() {
      if (!getState()) notify('cmpuishown');
    },
    tcString: () => (getState() ? encodeTcString(input()) : ''),
    uninstall() {
      off();
      window.removeEventListener('message', onMessage);
      locator?.remove();
      if (window.__tcfapi === api) delete window.__tcfapi;
      listeners.clear();
    },
  };
}
