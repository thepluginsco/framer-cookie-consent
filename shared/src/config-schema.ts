/**
 * Consent configuration schema — SINGLE SOURCE OF TRUTH.
 *
 * This module defines the complete shape of the banner configuration that the
 * Framer plugin ("Consentful") produces and the runtime consumes. BOTH halves
 * import from here so their expectations can never diverge.
 *
 * Design rules for this file:
 * - No external dependencies. It is imported by a <20KB browser runtime.
 * - Every exported symbol is JSDoc-documented.
 * - {@link mergeConfig}, {@link serialize}, and {@link parse} are PURE: they
 *   never mutate their inputs (including {@link DEFAULT_CONFIG}) and always
 *   return fresh objects, so they are trivially unit-testable.
 */

import { sanitizeForPublish } from './publish-sanitize.js';

/* -------------------------------------------------------------------------- */
/* Meta                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Schema version. Bump when the config shape changes in a breaking way so that
 * {@link mergeConfig} can migrate older embedded configs forward.
 */
export const CONFIG_SCHEMA_VERSION = 2 as const;

/* -------------------------------------------------------------------------- */
/* Consent categories & Consent Mode                                          */
/* -------------------------------------------------------------------------- */

/**
 * The Google Consent Mode v2 signals a category can control. The four ad /
 * analytics signals are the ones the runtime broadcasts as `granted`/`denied`;
 * `security_storage` is always granted and `functionality_storage` /
 * `personalization_storage` are surfaced for completeness in the UI.
 * @see https://developers.google.com/tag-platform/security/guides/consent
 */
export type ConsentModeSignal =
  | 'ad_storage'
  | 'analytics_storage'
  | 'ad_user_data'
  | 'ad_personalization'
  | 'functionality_storage'
  | 'personalization_storage'
  | 'security_storage';

/** The four signals the runtime actually flips granted/denied per consent. */
export const GRANTABLE_SIGNALS: readonly ConsentModeSignal[] = [
  'ad_storage',
  'analytics_storage',
  'ad_user_data',
  'ad_personalization',
];

/** Canonical id for a well-known category. Custom category ids are also allowed. */
export type KnownCategoryId = 'necessary' | 'functional' | 'analytics' | 'marketing' | 'preferences';

/**
 * A single consent category the visitor can accept or reject.
 *
 * The `necessary` category is special: it is always `required` and maps to no
 * grantable signals — {@link mergeConfig} enforces this regardless of input.
 */
export interface ConsentCategory {
  /** Stable identifier, referenced by {@link ManagedScript.category}. */
  id: KnownCategoryId | (string & {});
  /** Human-readable name shown in the preferences UI. */
  label: string;
  /** One-line explanation of what this category is used for. */
  description: string;
  /** If true, the category is always on and cannot be toggled off. */
  required: boolean;
  /**
   * Whether the category's toggle starts ON in the preferences dialog (an
   * opt-out default). Ignored for `required` categories, which are always on.
   */
  defaultEnabled: boolean;
  /** Consent Mode v2 signals granted when this category is accepted. */
  signals: ConsentModeSignal[];
}

/** Google Consent Mode v2 wiring. */
export interface ConsentModeConfig {
  /** Master switch for emitting Consent Mode signals at all. */
  enableConsentMode: boolean;
  /** Forward consent state across ad-click redirects via URL params. */
  enableUrlPassthrough: boolean;
  /** Redact ad-click identifiers while `ad_storage` is denied. */
  enableAdsDataRedaction: boolean;
  /** How long tags should wait for an update after the default is set (ms). */
  waitForUpdateMs: number;
  /**
   * Google's two Consent Mode implementations (Tier B #10). `basic` (default):
   * the Google tag set in Advanced → Google tag id stays blocked until consent.
   * `advanced`: it loads at once with every signal denied, so Google gets only
   * cookieless pings (for conversion modelling) until the visitor accepts.
   */
  implementation?: ConsentModeImplementation;
  /**
   * Server-side Google Tag Manager: your tagging server URL (e.g.
   * `https://sgtm.example.com`). The Google tag is loaded from it and sends
   * its hits there (`server_container_url`). Null = Google's own servers.
   */
  serverContainerUrl?: string | null;
  /** IAB TCF v2.3 (Tier B #7, C5): off by default; for sites running programmatic ads. */
  tcf?: TcfConfig;
}

/**
 * IAB Transparency & Consent Framework v2.3 (Tier B #7, C5). When enabled the
 * runtime exposes `window.__tcfapi`, writes the TC string (core + disclosed
 * vendors segments) to the `euconsent-v2` cookie, and maps the banner's
 * categories to TCF purposes. A TC string is only honoured by ad vendors when
 * `cmpId` is an IAB-registered CMP id; 0 = not registered (testing only).
 */
export interface TcfConfig {
  enabled: boolean;
  /** IAB-assigned CMP id (0 until registered). */
  cmpId: number;
  /** Our CMP version, bumped when the UI changes. */
  cmpVersion: number;
  /** Global Vendor List version the vendor ids were taken from. */
  vendorListVersion: number;
  /** TCF policy version written into the TC string (check the IAB spec at registration). */
  tcfPolicyVersion: number;
  /** GVL vendor ids this site works with (disclosed in the banner). */
  vendorIds: number[];
  /** Publisher country (ISO 3166-1 alpha-2); "AA" = unknown. */
  publisherCC: string;
}

export const DEFAULT_TCF: TcfConfig = {
  enabled: false,
  cmpId: 0,
  cmpVersion: 1,
  vendorListVersion: 0,
  tcfPolicyVersion: 5,
  vendorIds: [],
  publisherCC: 'AA',
};

/** Merge a TCF partial; ids are clamped to the TC string's field widths. */
export function mergeTcf(d: TcfConfig, p: DeepPartial<TcfConfig> | undefined): TcfConfig {
  const ids = Array.isArray(p?.vendorIds)
    ? [...new Set((p!.vendorIds as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535))]
        .sort((a, b) => a - b)
        .slice(0, 1000)
    : [...d.vendorIds];
  const cc = typeof p?.publisherCC === 'string' && /^[A-Za-z]{2}$/.test(p.publisherCC) ? p.publisherCC.toUpperCase() : d.publisherCC;
  const int = (v: unknown, f: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : f);
  return {
    enabled: typeof p?.enabled === 'boolean' ? p.enabled : d.enabled,
    cmpId: int(p?.cmpId, d.cmpId, 4095),
    cmpVersion: int(p?.cmpVersion, d.cmpVersion, 4095),
    vendorListVersion: int(p?.vendorListVersion, d.vendorListVersion, 4095),
    tcfPolicyVersion: int(p?.tcfPolicyVersion, d.tcfPolicyVersion, 63),
    vendorIds: ids,
    publisherCC: cc,
  };
}

export type ConsentModeImplementation = 'basic' | 'advanced';
export const CONSENT_MODE_IMPLEMENTATIONS: readonly ConsentModeImplementation[] = ['basic', 'advanced'];

/** A tagging-server URL we accept: https only, no path tricks. Returns the origin or null. */
export function normalizeServerContainerUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' && !u.username && !u.password ? u.origin : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Behavior                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * When the banner is shown to visitors.
 * - `everywhere` — every visitor, worldwide.
 * - `eu-only`    — only visitors detected in the EU / EEA (+ UK / CH / CA).
 * - `by-region`  — only visitors in the chosen {@link BehaviorConfig.showRegions} (Pro).
 */
export type ShowMode = 'everywhere' | 'eu-only' | 'by-region';

/**
 * A region the `by-region` rule can target. Zones: `EU` (EU/EEA), `UK`, `CH`,
 * `US-CA` (California), `US` (rest of the US), `OTHER` (rest of the world).
 * The country codes (`CA` Canada, `BR` Brazil, `AU` Australia, `IN` India)
 * need the accurate geo endpoint — the offline time-zone heuristic only
 * recognises the EU/EEA, UK, Switzerland and the US.
 */
export type ShowRegion = 'EU' | 'UK' | 'CH' | 'US-CA' | 'US' | 'CA' | 'BR' | 'AU' | 'IN' | 'OTHER';

/** Every {@link ShowRegion}, in picker order. */
export const SHOW_REGIONS: readonly ShowRegion[] = ['EU', 'UK', 'CH', 'US-CA', 'US', 'CA', 'BR', 'AU', 'IN', 'OTHER'];

/**
 * How consent is obtained — the legal model the banner enforces. Orthogonal to
 * {@link ShowMode} (which decides *where* the banner appears); this decides the
 * *default grant state before the visitor chooses*.
 * - `opt-in`  — GDPR-style. Nothing non-essential runs until the visitor
 *   explicitly accepts; the banner blocks/prompts by default.
 * - `opt-out` — CCPA-style implied consent. The author's default categories are
 *   granted on load (trackers run immediately) and the visitor can opt out
 *   afterwards (via the floating "cookie settings" button / preferences).
 * - `auto`    — region-aware: behaves as `opt-in` in regulated regions
 *   (EU/EEA, UK, Switzerland, California) or whenever region detection is
 *   uncertain (fail safe toward privacy), and as `opt-out` everywhere else. One
 *   configuration that is correct on both sides of the Atlantic.
 */
export type ConsentModel = 'opt-in' | 'opt-out' | 'auto';

/** Non-visual behavioural policy for the banner. */
export interface BehaviorConfig {
  /** Who sees the banner (see {@link ShowMode}). */
  showMode: ShowMode;
  /**
   * Regions that see the banner when `showMode` is `by-region` (Pro). Defaults
   * to the regulated set (EU/EEA, UK, Switzerland, California). Ignored by the
   * other show modes.
   */
  showRegions: ShowRegion[];
  /**
   * The consent model to enforce (see {@link ConsentModel}). `opt-in` is the
   * GDPR-safe default; `auto` adapts opt-in vs opt-out to the visitor's region.
   */
  consentModel: ConsentModel;
  /** If true, treat a browser Do Not Track signal as a rejection. */
  respectDoNotTrack: boolean;
  /**
   * If true, honour a browser Global Privacy Control signal as an opt-out of
   * sale/sharing. Unlike Do Not Track (a blanket reject), GPC targets ONLY the
   * ad/marketing categories (`ad_storage`/`ad_user_data`/`ad_personalization`) —
   * analytics and other non-advertising categories keep their author defaults.
   * Recognised as a valid opt-out under CCPA/CPRA and Colorado's law.
   */
  respectGpc: boolean;
  /**
   * When {@link BehaviorConfig.respectGpc} auto-applies a GPC opt-out, show a
   * small non-intrusive confirmation badge ("opt-out honored") so the visitor
   * can see their signal was respected. Purely a courtesy; no effect on gating.
   */
  gpcShowBadge: boolean;
  /** Remove the banner once the visitor has made a choice. */
  hideAfterChoice: boolean;
  /** Refresh the page when consent changes so tags re-evaluate. */
  reloadOnChange: boolean;
  /**
   * Opaque version tag for the consent copy. Changing it invalidates prior
   * decisions and re-prompts everyone (used for material policy changes).
   */
  reconsentVersion: string;
  /** Days a stored decision remains valid before re-prompting. */
  consentExpiryDays: number;
  /**
   * Hold third-party embeds (YouTube, Vimeo, TikTok, Instagram, X, Facebook,
   * Spotify, Google Maps, ...) behind a click-to-load placeholder until the
   * visitor consents to {@link BehaviorConfig.embedCategory}. Iframes marked up
   * with `data-cc-src` + `data-cc-category` are gated either way.
   */
  blockEmbeds: boolean;
  /** Consent category that unblocks detected embeds (default `marketing`). */
  embedCategory: string;
}

/* -------------------------------------------------------------------------- */
/* Geo (accurate region source — Pro)                                         */
/* -------------------------------------------------------------------------- */

/**
 * Accurate region detection (Pro). The free default infers a coarse region from
 * the browser time zone (see the runtime's `geo` module) — good enough to fail
 * safe, but fooled by VPNs/travel. When {@link GeoConfig.endpoint} is set, the
 * runtime instead asks that endpoint for the visitor's real country (typically a
 * tiny Cloudflare Worker echoing the `cf-ipcountry` request header), and merges
 * the authoritative answer over the heuristic. Empty endpoint = free heuristic.
 */
export interface GeoConfig {
  /**
   * URL of a region endpoint returning the visitor's country. Empty string uses
   * the free client-side heuristic and makes NO network call. The endpoint must
   * return JSON like `{ "country": "DE" }` (an ISO-3166-1 alpha-2 code); a
   * `region` field of `"US-CA"` may be sent to flag California.
   */
  endpoint: string;
}

/* -------------------------------------------------------------------------- */
/* Analytics (consent event collection — Pro)                                 */
/* -------------------------------------------------------------------------- */

/**
 * Consent analytics (Pro). When {@link AnalyticsConfig.endpoint} is set, the
 * runtime sends a tiny, **anonymous** event on each consent decision (the
 * decision type + which categories were granted — NO IP, cookies, or identifiers)
 * to that endpoint, typically a Cloudflare Worker that keeps daily aggregate
 * counts. The plugin's Insights tab reads those aggregates back to show
 * accept/reject rates. Empty endpoint = disabled, and NO event is ever sent.
 */
export interface AnalyticsConfig {
  /** URL of the collection endpoint. Empty disables analytics entirely. */
  endpoint: string;
}

/* -------------------------------------------------------------------------- */
/* Consent receipts (verifiable decision records)                             */
/* -------------------------------------------------------------------------- */

/**
 * Consent receipts. When enabled (the default), the runtime stamps a
 * verifiable, timestamped record onto every consent decision and stores it
 * client-side alongside the consent cookie. The visitor (or the site owner)
 * can retrieve it via `window.CookieConsent.exportReceipt()` or download it as
 * JSON via `downloadReceipt()`. This is ∅-infra: the receipt never leaves the
 * browser unless a central log {@link ReceiptsConfig.endpoint} is configured.
 *
 * A receipt carries a tamper-evident fingerprint over its own contents — not a
 * cryptographic signature (the zero-server design holds no signing key), but a
 * stable integrity digest so an altered receipt is detectable.
 */
export interface ReceiptsConfig {
  /** Stamp a receipt on each decision and persist it with the consent record. */
  enabled: boolean;
  /**
   * Optional endpoint for a central receipt log (Pro). When set, each receipt is
   * additionally POSTed here (best-effort, like {@link AnalyticsConfig}) so the
   * site owner keeps an auditable copy. Empty = receipts stay entirely on the
   * visitor's device and NO network call is ever made.
   */
  endpoint: string;
}

/* -------------------------------------------------------------------------- */
/* Preference center (Phase 4.2)                                              */
/* -------------------------------------------------------------------------- */

/**
 * The "full preference center" — how much detail the runtime's preferences
 * modal reveals, and whether visitors can consent at the individual-vendor
 * level rather than only per category.
 *
 * Both flags are ∅-infra and default OFF, so the modal keeps its simple
 * per-category shape unless the author opts in. When {@link showVendors} is on,
 * each category lists the {@link ManagedScript} vendors it gates (name +
 * provider + {@link ManagedScript.purpose}) for transparency. When
 * {@link perVendorToggles} is *also* on, every listed vendor gets its own
 * on/off switch, and a vendor a visitor turns off is held back by the script
 * blocker even while its category is granted.
 *
 * Per-vendor control applies only to config-authored {@link ManagedScript}
 * entries (they carry stable ids). Markup `type="text/plain"` placeholders on
 * the page have no vendor id and stay category-gated — compliance is unchanged
 * for them.
 */
export interface PreferenceCenterConfig {
  /** List the individual vendors under each category in the preferences modal. */
  showVendors: boolean;
  /** Give each listed vendor its own on/off switch (per-vendor consent). */
  perVendorToggles: boolean;
}

/* -------------------------------------------------------------------------- */
/* A/B consent-rate testing (Phase 4.1)                                       */
/* -------------------------------------------------------------------------- */

/**
 * A single banner variant in an A/B consent-rate test.
 *
 * A variant may override ONLY presentation — copy, banner layout and theme —
 * never the categories, scripts, consent model or Consent Mode wiring. That
 * constraint is deliberate and load-bearing: an A/B test changes how the banner
 * LOOKS and READS, never what it blocks or the legal basis it enforces, so the
 * guiding principle "compliance always runs, identically" holds across every
 * variant. Omitted override fields inherit the base config verbatim.
 */
export interface AbVariant {
  /** Stable id used to bucket visitors and tag analytics (e.g. `'A'`, `'B'`). */
  id: string;
  /** Human label for the plugin editor and dashboard (e.g. `'Short copy'`). */
  label: string;
  /** Relative selection weight (≥ 0); higher gets more traffic. Default `1`. */
  weight: number;
  /** Copy overrides (a subset of {@link StringsConfig}). */
  strings: Partial<Pick<StringsConfig, 'title' | 'message' | 'acceptAll' | 'rejectAll' | 'customize'>>;
  /** Banner-layout overrides (a subset of {@link BannerConfig}). */
  banner: Partial<Pick<BannerConfig, 'layout' | 'position' | 'showRejectButton' | 'showPreferencesButton'>>;
  /** Theme overrides (a subset of {@link ThemeConfig}). */
  theme: Partial<Pick<ThemeConfig, 'accent' | 'mode' | 'borderRadius'>>;
}

/**
 * A/B consent-rate test (Pro / depth). When {@link AbTestConfig.enabled} with two
 * or more variants, the runtime buckets each visitor into one variant (sticky +
 * weighted), renders that variant's presentation, and tags every consent-
 * analytics event with the assigned variant id — so the Insights dashboard can
 * compare accept / reject / customise rates per variant (and per region).
 *
 * Assignment is ∅-infra (client-side, sticky in localStorage); only the
 * per-variant NUMBERS depend on the analytics Worker being deployed. With fewer
 * than two variants (or disabled) the test is inert and the base config renders.
 */
export interface AbTestConfig {
  /** Master switch. Off (default) → no bucketing; the base config renders as-is. */
  enabled: boolean;
  /** Variants under test. Fewer than two → inert (base config renders). */
  variants: AbVariant[];
}

/* -------------------------------------------------------------------------- */
/* Banner layout                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Where the banner is anchored on screen. Only meaningful for the `card`
 * layout; `bar` always spans the bottom edge and `modal` is always centered.
 */
export type BannerPosition =
  | 'bottom-left'
  | 'bottom-right'
  | 'bottom-center'
  | 'center';

/** Visual shape of the banner. */
export type BannerLayout = 'card' | 'bar' | 'modal';

/** Layout / call-to-action configuration for the banner. */
export interface BannerConfig {
  /** `card` floats a compact box; `bar` spans the bottom; `modal` is centered. */
  layout: BannerLayout;
  /** Anchor position on screen (card layout only). */
  position: BannerPosition;
  /** Dim and block the page behind the banner with a backdrop overlay. */
  overlay: boolean;
  /** Show an explicit "Reject all" button (recommended for GDPR). */
  showRejectButton: boolean;
  /** Show a "Manage preferences" control that opens per-category toggles. */
  showPreferencesButton: boolean;
}

/* -------------------------------------------------------------------------- */
/* Styling                                                                    */
/* -------------------------------------------------------------------------- */

/** Which colour scheme the banner renders in. */
export type ThemeMode = 'light' | 'dark' | 'auto';

/**
 * Visual theme. The banner derives its full palette (background, text, borders)
 * from {@link ThemeConfig.mode} and {@link ThemeConfig.accent}; only the accent,
 * mode, corner radius and font are author-controlled — matching the Consentful
 * Style tab exactly.
 */
export interface ThemeConfig {
  /** Accent colour (buttons, links, toggles). Any valid CSS color string. */
  accent: string;
  /** Light, dark, or follow the visitor's system preference. */
  mode: ThemeMode;
  /** Corner radius in pixels. */
  borderRadius: number;
  /** CSS font-family. `inherit` adopts the site's font. */
  fontFamily: string;
}

/* -------------------------------------------------------------------------- */
/* Text / i18n                                                                */
/* -------------------------------------------------------------------------- */

/** Localizable label + description for one category, keyed by category id. */
export interface CategoryStrings {
  /** Overrides {@link ConsentCategory.label} at render time. */
  label: string;
  /** Overrides {@link ConsentCategory.description} at render time. */
  description: string;
}

/**
 * The subset of {@link StringsConfig} that can be translated per-locale. Excludes
 * the privacy-policy URL (a URL, not copy), `poweredByHidden` (a license flag),
 * and `translations` itself (no nesting). Every field is optional in a
 * translation: missing keys fall back to the base {@link StringsConfig}.
 */
export interface LocaleStrings {
  /** Banner heading. */
  title: string;
  /** Banner body copy. */
  message: string;
  /** Accept-all button label. */
  acceptAll: string;
  /** Reject-all button label. */
  rejectAll: string;
  /** Manage-preferences control label. */
  customize: string;
  /** Save-choices button label. */
  savePreferences: string;
  /** Download-consent-receipt control label (preferences view). */
  downloadReceipt: string;
  /** Heading above a category's per-vendor list in the preference center. */
  vendorsHeading: string;
  /** Preference-center heading. */
  preferencesTitle: string;
  /** Preference-center subheading. */
  preferencesSubtitle: string;
  /** Badge beside a required category's name. */
  alwaysOn: string;
  /** Text inside a required category's static switch. */
  onLabel: string;
  /** Reassurance line in the preference-center footer. */
  preferencesNote: string;
  /** Accessible label of the close (×) buttons. */
  closeLabel: string;
  /** Privacy policy link label (the URL stays shared across locales). */
  privacyPolicyLabel: string;
  /** Text on a blocked embed's placeholder; `{service}` becomes the provider (YouTube, ...). */
  embedBlocked: string;
  /** Button on a blocked embed's placeholder that loads it. */
  embedLoad: string;
  /** Per-category copy overrides, keyed by category id. */
  categories: Record<string, CategoryStrings>;
}

/**
 * All user-facing copy. `categories` holds per-category label/description
 * overrides keyed by {@link ConsentCategory.id}, kept here (not only on the
 * category) so the whole UI can be localized from one object.
 */
export interface StringsConfig {
  /** Banner heading. */
  title: string;
  /** Banner body copy. */
  message: string;
  /** Accept-all button label. */
  acceptAll: string;
  /** Reject-all button label. */
  rejectAll: string;
  /** Manage-preferences / customize control label. */
  customize: string;
  /** Save-choices button label (in the preferences view). */
  savePreferences: string;
  /** Download-consent-receipt control label (shown in the preferences view once a decision exists). */
  downloadReceipt: string;
  /** Heading above a category's per-vendor list in the preference center. */
  vendorsHeading: string;
  /** Preference-center heading. */
  preferencesTitle: string;
  /** Preference-center subheading. */
  preferencesSubtitle: string;
  /** Badge beside a required category's name. */
  alwaysOn: string;
  /** Text inside a required category's static switch. */
  onLabel: string;
  /** Reassurance line in the preference-center footer. */
  preferencesNote: string;
  /** Accessible label of the close (×) buttons. */
  closeLabel: string;
  /** Privacy policy link label. */
  privacyPolicyLabel: string;
  /** Text on a blocked embed's placeholder; `{service}` becomes the provider (YouTube, ...). */
  embedBlocked: string;
  /** Button on a blocked embed's placeholder that loads it. */
  embedLoad: string;
  /** Privacy policy URL. */
  privacyPolicyUrl: string;
  /** Per-category copy overrides, keyed by category id. */
  categories: Record<string, CategoryStrings>;
  /** Hide the "Powered by" credit (white-label; gated by license tier). */
  poweredByHidden: boolean;
  /**
   * Per-locale copy overrides (Pro), keyed by a lowercase language subtag
   * (`'de'`, `'fr'`, `'pt'`). The runtime picks the entry matching the visitor's
   * browser language and overlays it on the base copy; unmatched visitors get
   * the base copy. Empty by default.
   */
  translations: Record<string, Partial<LocaleStrings>>;
  /**
   * Language the base copy is written in (a language subtag like `'sv'`). Picks
   * the built-in pack that localizes any copy still at its English default.
   * Empty = use the page's `<html lang>`.
   */
  language: string;
}

/* -------------------------------------------------------------------------- */
/* Managed (gated) scripts                                                    */
/* -------------------------------------------------------------------------- */

/** How a managed script is delivered. */
export type ScriptType = 'src' | 'inline';

/**
 * A tracking tag the runtime should hold back until the visitor consents to its
 * {@link ManagedScript.category}. The blocker activates it afterwards.
 */
export interface ManagedScript {
  /** Stable identifier for this script entry. */
  id: string;
  /** Human-readable name shown in the plugin (e.g. "Google Analytics 4"). */
  name: string;
  /** Source domain shown in the plugin (e.g. "googletagmanager.com"). */
  provider: string;
  /** Optional vendor tag id shown in the plugin (e.g. "G-4XZ8QP"). */
  tagId: string;
  /**
   * One-line, visitor-facing explanation of what this vendor does. Shown in the
   * preference center's per-vendor list when
   * {@link PreferenceCenterConfig.showVendors} is on. Empty falls back to the
   * provider/name, so it is safe to leave blank.
   */
  purpose: string;
  /** Category id whose consent unblocks this script. */
  category: KnownCategoryId | (string & {});
  /** `src` loads an external URL; `inline` executes inline code. */
  type: ScriptType;
  /** The `src` URL (for `src`) or the code body (for `inline`). */
  value: string;
  /** Whether to load the (`src`) script asynchronously. */
  async: boolean;
}

/* -------------------------------------------------------------------------- */
/* Advanced                                                                   */
/* -------------------------------------------------------------------------- */

/** Where the persistent re-open button floats. */
export type FloatingButtonPosition =
  | 'bottom-left'
  | 'bottom-right'
  | 'top-left'
  | 'top-right';

/** Power-user / convenience options. */
export interface AdvancedConfig {
  /** Extra CSS injected alongside the banner styles. */
  customCss: string;
  /**
   * Optional Google tag id (e.g. `G-XXXX` / `AW-XXXX`). When set, the runtime
   * can bootstrap a minimal `gtag` for Consent Mode convenience.
   */
  googleTagId: string | null;
  /** Show a small persistent "cookie settings" button after consent. */
  floatingButton: boolean;
  /** Corner the floating button sits in. */
  floatingButtonPosition: FloatingButtonPosition;
}

/* -------------------------------------------------------------------------- */
/* License                                                                    */
/* -------------------------------------------------------------------------- */

/** License tier, validated client-side via a Lemon Squeezy key. */
export type LicenseTier = 'trial' | 'lifetime' | 'pro' | 'agency';

/** Licensing state embedded in the config. */
export interface LicenseConfig {
  /**
   * Portal license key the site was activated with, or `null` when unactivated.
   * Display/reference only — the runtime does NOT gate on this; it fetches and
   * verifies a domain-scoped token at boot (see the runtime's `entitlement`
   * module). The plugin uses it to register/renew the site's seat.
   */
  key: string | null;
  /** Entitlement tier last reported by the portal — an editor-UI hint only. */
  tier: LicenseTier;
  /** Whether white-labelling was entitled at activation — an editor-UI hint only. */
  whiteLabel: boolean;
  /**
   * Optional override for the licensing-API origin the runtime calls (e.g. to
   * point a specific site at staging). Empty = the runtime's baked production
   * default. Rarely set.
   */
  portalApiBaseUrl?: string;
  /**
   * Editor-only: a free user is trying every Pro control on staging (plan
   * P4 #2). Never published (stripped with the rest of the licence block);
   * publishing marks the config `meta.proTrial` instead.
   */
  tryPro?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Root config                                                                */
/* -------------------------------------------------------------------------- */

/** Meta section for forward-migration. */
export interface MetaConfig {
  /** Schema version this config was written against. */
  schemaVersion: number;
  /**
   * Set on a FREE site that published while trying Pro on staging (plan P4 #2).
   * The runtime then applies the free-plan limits on any non-preview host at
   * boot, so the Pro settings only ever run on staging/preview addresses.
   */
  proTrial?: boolean;
}

/**
 * The complete cookie-consent configuration. This is the ONLY contract shared
 * between the plugin (writer) and the runtime (reader).
 */
export interface CookieConsentConfig {
  /** Versioning/migration metadata. */
  meta: MetaConfig;
  /** Ordered list of consent categories. */
  categories: ConsentCategory[];
  /** Google Consent Mode v2 wiring. */
  consentMode: ConsentModeConfig;
  /** Behavioural policy (when/how the banner shows). */
  behavior: BehaviorConfig;
  /** Accurate region source (Pro); empty endpoint uses the free heuristic. */
  geo: GeoConfig;
  /** Anonymous consent analytics (Pro); empty endpoint = disabled. */
  analytics: AnalyticsConfig;
  /** Verifiable consent receipts (client-side; central log optional). */
  receipts: ReceiptsConfig;
  /** Preference-center detail level + per-vendor consent (both off by default). */
  preferenceCenter: PreferenceCenterConfig;
  /** A/B consent-rate test (Pro); disabled with no variants by default. */
  abTest: AbTestConfig;
  /** Banner layout and CTAs. */
  banner: BannerConfig;
  /** Visual theme. */
  theme: ThemeConfig;
  /** User-facing copy. */
  strings: StringsConfig;
  /** Tracking scripts to gate behind consent. */
  scripts: ManagedScript[];
  /** Advanced / convenience options. */
  advanced: AdvancedConfig;
  /** Licensing state. */
  license: LicenseConfig;
}

/* -------------------------------------------------------------------------- */
/* Defaults                                                                    */
/* -------------------------------------------------------------------------- */

/** Every recognized Consent Mode signal, for validation. */
const ALL_SIGNALS: readonly ConsentModeSignal[] = [
  'ad_storage',
  'analytics_storage',
  'ad_user_data',
  'ad_personalization',
  'functionality_storage',
  'personalization_storage',
  'security_storage',
];

/**
 * The default consent categories. Kept as a named const so the default
 * per-category strings ({@link defaultCategoryStrings}) can be DERIVED from it
 * instead of duplicating every label/description literal (which also keeps the
 * shipped runtime bundle lean).
 */
const DEFAULT_CATEGORIES: ConsentCategory[] = [
  {
    id: 'necessary',
    label: 'Strictly necessary',
    description: 'Required for the site to function. Cannot be switched off.',
    required: true,
    defaultEnabled: true,
    signals: ['security_storage'],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    description: 'Helps us understand how visitors use the site.',
    required: false,
    // Off until the visitor switches it on: an optional category that starts
    // enabled is a pre-ticked box, which GDPR consent doesn't allow.
    defaultEnabled: false,
    signals: ['analytics_storage'],
  },
  {
    id: 'marketing',
    label: 'Marketing',
    description: 'Used to deliver relevant ads and measure campaigns.',
    required: false,
    defaultEnabled: false,
    signals: ['ad_storage', 'ad_user_data', 'ad_personalization'],
  },
  {
    id: 'preferences',
    label: 'Preferences',
    description: 'Remembers choices like language and region.',
    required: false,
    defaultEnabled: false,
    signals: ['functionality_storage'],
  },
];

/** Build the default per-category string overrides from {@link DEFAULT_CATEGORIES}. */
function defaultCategoryStrings(): Record<string, CategoryStrings> {
  const out: Record<string, CategoryStrings> = {};
  for (const c of DEFAULT_CATEGORIES) out[c.id] = { label: c.label, description: c.description };
  return out;
}

/**
 * A complete, valid default configuration. Every field is populated; this is
 * the base that {@link mergeConfig} fills partials onto. Treat as immutable —
 * the merge helpers deep-clone before returning, never mutating this object.
 */
export const DEFAULT_CONFIG: CookieConsentConfig = {
  meta: { schemaVersion: CONFIG_SCHEMA_VERSION },
  categories: DEFAULT_CATEGORIES,
  consentMode: {
    enableConsentMode: true,
    enableUrlPassthrough: false,
    enableAdsDataRedaction: true,
    waitForUpdateMs: 500,
    implementation: 'basic',
    serverContainerUrl: null,
    tcf: DEFAULT_TCF,
  },
  behavior: {
    showMode: 'eu-only',
    showRegions: ['EU', 'UK', 'CH', 'US-CA'],
    consentModel: 'opt-in',
    respectDoNotTrack: true,
    respectGpc: true,
    gpcShowBadge: true,
    hideAfterChoice: true,
    reloadOnChange: false,
    reconsentVersion: '1',
    consentExpiryDays: 180,
    blockEmbeds: false,
    embedCategory: 'marketing',
  },
  geo: {
    endpoint: '',
  },
  analytics: {
    endpoint: '',
  },
  receipts: {
    enabled: true,
    endpoint: '',
  },
  preferenceCenter: {
    showVendors: false,
    perVendorToggles: false,
  },
  abTest: {
    enabled: false,
    variants: [],
  },
  banner: {
    layout: 'card',
    position: 'bottom-right',
    overlay: false,
    showRejectButton: true,
    showPreferencesButton: true,
  },
  theme: {
    accent: '#2F6FED',
    mode: 'light',
    borderRadius: 16,
    fontFamily: 'inherit',
  },
  strings: {
    title: 'We value your privacy',
    message:
      'We use cookies to improve your experience, analyze traffic and personalize content. Choose which categories to allow.',
    acceptAll: 'Accept all',
    rejectAll: 'Reject all',
    customize: 'Manage preferences',
    savePreferences: 'Save choices',
    downloadReceipt: 'Download consent receipt',
    vendorsHeading: 'Services',
    preferencesTitle: 'Privacy preferences',
    preferencesSubtitle: 'Choose which cookies to allow. You can update your preferences anytime from here.',
    alwaysOn: 'Always on',
    onLabel: 'ON',
    preferencesNote: 'You can change your preferences at any time.',
    closeLabel: 'Close',
    privacyPolicyLabel: 'Privacy Policy',
    embedBlocked: 'This content is hosted by {service}, which may set cookies.',
    embedLoad: 'Load content',
    // Empty until the site owner adds theirs: the banner leaves the link out
    // rather than pointing visitors at a placeholder.
    privacyPolicyUrl: '',
    categories: defaultCategoryStrings(),
    poweredByHidden: false,
    translations: {},
    language: '',
  },
  scripts: [],
  advanced: {
    customCss: '',
    googleTagId: null,
    floatingButton: false,
    floatingButtonPosition: 'bottom-left',
  },
  license: {
    key: null,
    tier: 'trial',
    whiteLabel: false,
    portalApiBaseUrl: '',
    tryPro: false,
  },
};

/* -------------------------------------------------------------------------- */
/* Deep-partial + primitive coercion helpers                                  */
/* -------------------------------------------------------------------------- */

/**
 * Recursively-optional version of a type. Arrays keep their element shape (also
 * made deep-partial); primitives are unchanged. Used as the accepted input to
 * {@link mergeConfig}.
 */
export type DeepPartial<T> = T extends readonly (infer U)[]
  ? DeepPartial<U>[]
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

/** Coerce to a string, falling back when the value is not a string. */
function strOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

/** Coerce to `string | null`, falling back when the value is neither. */
function strOrNull(value: unknown, fallback: string | null): string | null {
  if (typeof value === 'string') return value;
  if (value === null) return null;
  return fallback;
}

/** Coerce to a boolean, falling back when the value is not a boolean. */
function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** Coerce to a finite number, falling back otherwise, then clamp to [min, max]. */
function numOr(value: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

/** Return `value` if it is one of `allowed`, otherwise `fallback`. */
function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/** Keep only recognized Consent Mode signals from an arbitrary input array. */
function normalizeSignals(input: unknown): ConsentModeSignal[] | undefined {
  if (!Array.isArray(input)) return undefined;
  const all = ALL_SIGNALS as readonly string[];
  return input.filter((s): s is ConsentModeSignal => typeof s === 'string' && all.includes(s));
}

/* -------------------------------------------------------------------------- */
/* Section mergers (each pure: reads defaults + partial, returns fresh object) */
/* -------------------------------------------------------------------------- */

const SHOW_MODES: readonly ShowMode[] = ['everywhere', 'eu-only', 'by-region'];
const CONSENT_MODELS: readonly ConsentModel[] = ['opt-in', 'opt-out', 'auto'];
const POSITIONS: readonly BannerPosition[] = [
  'bottom-left',
  'bottom-right',
  'bottom-center',
  'center',
];
const LAYOUTS: readonly BannerLayout[] = ['card', 'bar', 'modal'];
const THEME_MODES: readonly ThemeMode[] = ['light', 'dark', 'auto'];
const SCRIPT_TYPES: readonly ScriptType[] = ['src', 'inline'];
const FLOATING_POSITIONS: readonly FloatingButtonPosition[] = [
  'bottom-left',
  'bottom-right',
  'top-left',
  'top-right',
];
const TIERS: readonly LicenseTier[] = ['trial', 'lifetime', 'pro', 'agency'];

/** Deep-clone one category (so defaults are never shared by reference). */
function cloneCategory(c: ConsentCategory): ConsentCategory {
  return { ...c, signals: [...c.signals] };
}

/** Normalize a single (possibly partial/legacy) category onto known defaults. */
function normalizeCategory(
  input: DeepPartial<ConsentCategory>,
  byId: ReadonlyMap<string, ConsentCategory>,
): ConsentCategory {
  const id = strOr(input.id, 'category');
  const base = byId.get(id);
  const required = boolOr(input.required, base?.required ?? false);
  const category: ConsentCategory = {
    id,
    label: strOr(input.label, base?.label ?? id),
    description: strOr(input.description, base?.description ?? ''),
    required,
    defaultEnabled: boolOr(input.defaultEnabled, base?.defaultEnabled ?? false),
    signals: normalizeSignals(input.signals) ?? (base ? [...base.signals] : []),
  };
  // The `necessary` category is always on (and pre-enabled), never opt-out.
  if (id === 'necessary') {
    category.required = true;
    category.defaultEnabled = true;
  }
  // Required categories are always enabled.
  if (category.required) category.defaultEnabled = true;
  return category;
}

/**
 * Under an opt-in consent model no optional category may start switched on: a
 * pre-ticked box is not valid GDPR consent. Returns the categories with every
 * non-required `defaultEnabled` forced to `false` when `model` is `'opt-in'`
 * (unchanged otherwise — opt-out and auto use the defaults as implied consent
 * in non-opt-in regions). Pure; exported for the editor and tests.
 */
export function enforceOptInDefaults(categories: ConsentCategory[], model: ConsentModel): ConsentCategory[] {
  if (model !== 'opt-in') return categories;
  return categories.map((c) => (c.required || !c.defaultEnabled ? c : { ...c, defaultEnabled: false }));
}

/** Merge the categories array; a provided array is authoritative but normalized. */
function mergeCategories(
  d: ConsentCategory[],
  p: DeepPartial<ConsentCategory>[] | undefined,
): ConsentCategory[] {
  const byId = new Map(d.map((c) => [c.id, c] as const));
  if (!Array.isArray(p)) return d.map(cloneCategory);
  return p.map((pc) => normalizeCategory(pc, byId));
}

/** Merge Consent Mode config. */
function mergeConsentMode(
  d: ConsentModeConfig,
  p: DeepPartial<ConsentModeConfig> | undefined,
): ConsentModeConfig {
  return {
    enableConsentMode: boolOr(p?.enableConsentMode, d.enableConsentMode),
    enableUrlPassthrough: boolOr(p?.enableUrlPassthrough, d.enableUrlPassthrough),
    enableAdsDataRedaction: boolOr(p?.enableAdsDataRedaction, d.enableAdsDataRedaction),
    waitForUpdateMs: numOr(p?.waitForUpdateMs, d.waitForUpdateMs, 0, 10_000),
    implementation: oneOf(p?.implementation, CONSENT_MODE_IMPLEMENTATIONS, d.implementation ?? 'basic'),
    // Kept as typed (the editor saves on every keystroke); the runtime only
    // ever uses normalizeServerContainerUrl() of it.
    serverContainerUrl:
      p && 'serverContainerUrl' in p
        ? typeof p.serverContainerUrl === 'string' && p.serverContainerUrl.trim()
          ? p.serverContainerUrl.trim().slice(0, 200)
          : null
        : (d.serverContainerUrl ?? null),
    tcf: mergeTcf(d.tcf ?? DEFAULT_TCF, p?.tcf),
  };
}

/** Merge behavioural config. */
function mergeBehavior(d: BehaviorConfig, p: DeepPartial<BehaviorConfig> | undefined): BehaviorConfig {
  return {
    showMode: oneOf(p?.showMode, SHOW_MODES, d.showMode),
    showRegions: Array.isArray(p?.showRegions)
      ? SHOW_REGIONS.filter((r) => (p.showRegions as unknown[]).includes(r))
      : [...d.showRegions],
    consentModel: oneOf(p?.consentModel, CONSENT_MODELS, d.consentModel),
    respectDoNotTrack: boolOr(p?.respectDoNotTrack, d.respectDoNotTrack),
    respectGpc: boolOr(p?.respectGpc, d.respectGpc),
    gpcShowBadge: boolOr(p?.gpcShowBadge, d.gpcShowBadge),
    hideAfterChoice: boolOr(p?.hideAfterChoice, d.hideAfterChoice),
    reloadOnChange: boolOr(p?.reloadOnChange, d.reloadOnChange),
    reconsentVersion: strOr(p?.reconsentVersion, d.reconsentVersion),
    consentExpiryDays: numOr(p?.consentExpiryDays, d.consentExpiryDays, 0, 3650),
    blockEmbeds: boolOr(p?.blockEmbeds, d.blockEmbeds),
    embedCategory: /^[a-z0-9_-]{1,64}$/i.test(String(p?.embedCategory ?? ''))
      ? String(p?.embedCategory)
      : d.embedCategory,
  };
}

/** Merge geo (accurate region source) config. */
function mergeGeo(d: GeoConfig, p: DeepPartial<GeoConfig> | undefined): GeoConfig {
  return {
    endpoint: strOr(p?.endpoint, d.endpoint),
  };
}

/** Merge analytics (consent event collection) config. */
function mergeAnalytics(d: AnalyticsConfig, p: DeepPartial<AnalyticsConfig> | undefined): AnalyticsConfig {
  return {
    endpoint: strOr(p?.endpoint, d.endpoint),
  };
}

/** Merge consent-receipts config. */
function mergeReceipts(d: ReceiptsConfig, p: DeepPartial<ReceiptsConfig> | undefined): ReceiptsConfig {
  return {
    enabled: boolOr(p?.enabled, d.enabled),
    endpoint: strOr(p?.endpoint, d.endpoint),
  };
}

/** Return a trimmed non-empty string, or `undefined` — for optional overrides. */
function optStr(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

/** Return a validated enum member, or `undefined` when absent/invalid. */
function optOneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

/** Return a clamped integer, or `undefined` when absent/invalid. */
function optNum(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, value));
}

/** Assign `value` onto `target[key]` only when defined (keeps overrides sparse). */
function put<T, K extends keyof T>(target: T, key: K, value: T[K] | undefined): void {
  if (value !== undefined) target[key] = value;
}

/** Normalize one A/B variant, keeping only present, valid presentation overrides. */
function normalizeVariant(p: DeepPartial<AbVariant> | undefined, index: number): AbVariant {
  const strings: AbVariant['strings'] = {};
  put(strings, 'title', optStr(p?.strings?.title));
  put(strings, 'message', optStr(p?.strings?.message));
  put(strings, 'acceptAll', optStr(p?.strings?.acceptAll));
  put(strings, 'rejectAll', optStr(p?.strings?.rejectAll));
  put(strings, 'customize', optStr(p?.strings?.customize));

  const banner: AbVariant['banner'] = {};
  put(banner, 'layout', optOneOf(p?.banner?.layout, LAYOUTS));
  put(banner, 'position', optOneOf(p?.banner?.position, POSITIONS));
  put(banner, 'showRejectButton', typeof p?.banner?.showRejectButton === 'boolean' ? p.banner.showRejectButton : undefined);
  put(banner, 'showPreferencesButton', typeof p?.banner?.showPreferencesButton === 'boolean' ? p.banner.showPreferencesButton : undefined);

  const theme: AbVariant['theme'] = {};
  put(theme, 'accent', optStr(p?.theme?.accent));
  put(theme, 'mode', optOneOf(p?.theme?.mode, THEME_MODES));
  put(theme, 'borderRadius', optNum(p?.theme?.borderRadius, 0, 40));

  return {
    id: strOr(p?.id, '').trim() || `V${index + 1}`,
    label: strOr(p?.label, ''),
    weight: numOr(p?.weight, 1, 0, 1_000_000),
    strings,
    banner,
    theme,
  };
}

/** Merge the A/B consent-rate test config (a provided variants array is authoritative). */
function mergeAbTest(d: AbTestConfig, p: DeepPartial<AbTestConfig> | undefined): AbTestConfig {
  return {
    enabled: boolOr(p?.enabled, d.enabled),
    variants: Array.isArray(p?.variants)
      ? p.variants.map((v, i) => normalizeVariant(v, i))
      : d.variants.map((v, i) => normalizeVariant(v, i)),
  };
}

/** Merge banner layout config. */
function mergeBanner(d: BannerConfig, p: DeepPartial<BannerConfig> | undefined): BannerConfig {
  return {
    layout: oneOf(p?.layout, LAYOUTS, d.layout),
    position: oneOf(p?.position, POSITIONS, d.position),
    overlay: boolOr(p?.overlay, d.overlay),
    showRejectButton: boolOr(p?.showRejectButton, d.showRejectButton),
    showPreferencesButton: boolOr(p?.showPreferencesButton, d.showPreferencesButton),
  };
}

/** Merge visual theme. */
function mergeTheme(d: ThemeConfig, p: DeepPartial<ThemeConfig> | undefined): ThemeConfig {
  return {
    accent: strOr(p?.accent, d.accent),
    mode: oneOf(p?.mode, THEME_MODES, d.mode),
    borderRadius: numOr(p?.borderRadius, d.borderRadius, 0, 40),
    fontFamily: strOr(p?.fontFamily, d.fontFamily),
  };
}

/** Merge the per-category string overrides record. */
function mergeCategoryStrings(
  d: Record<string, CategoryStrings>,
  p: Record<string, DeepPartial<CategoryStrings> | undefined> | undefined,
): Record<string, CategoryStrings> {
  const out: Record<string, CategoryStrings> = {};
  for (const [k, v] of Object.entries(d)) {
    out[k] = { label: v.label, description: v.description };
  }
  if (p && typeof p === 'object') {
    for (const [k, v] of Object.entries(p)) {
      const base = out[k];
      out[k] = {
        label: strOr(v?.label, base?.label ?? k),
        description: strOr(v?.description, base?.description ?? ''),
      };
    }
  }
  return out;
}

/** Keys of {@link LocaleStrings} that are simple strings (not the categories map). */
const LOCALE_STRING_KEYS: readonly Exclude<keyof LocaleStrings, 'categories'>[] = [
  'title',
  'message',
  'acceptAll',
  'rejectAll',
  'customize',
  'savePreferences',
  'downloadReceipt',
  'vendorsHeading',
  'preferencesTitle',
  'preferencesSubtitle',
  'alwaysOn',
  'onLabel',
  'preferencesNote',
  'closeLabel',
  'privacyPolicyLabel',
  'embedBlocked',
  'embedLoad',
];

/**
 * Normalize one locale's partial overrides: keep only recognized string fields
 * that are actually strings, plus a sanitized `categories` map. Unknown keys and
 * wrong-typed values are dropped, so a corrupt embed can't inject junk.
 */
function normalizeLocale(input: DeepPartial<LocaleStrings> | undefined): Partial<LocaleStrings> {
  const out: Partial<LocaleStrings> = {};
  if (!input || typeof input !== 'object') return out;
  for (const key of LOCALE_STRING_KEYS) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v === 'string') out[key] = v;
  }
  if (input.categories && typeof input.categories === 'object') {
    const cats: Record<string, CategoryStrings> = {};
    for (const [id, cs] of Object.entries(input.categories)) {
      if (cs && typeof cs === 'object') {
        cats[id] = { label: strOr(cs.label, ''), description: strOr(cs.description, '') };
      }
    }
    if (Object.keys(cats).length > 0) out.categories = cats;
  }
  return out;
}

/** Merge the per-locale translations map (a provided map replaces defaults, sanitized). */
function mergeTranslations(
  d: Record<string, Partial<LocaleStrings>>,
  p: Record<string, DeepPartial<LocaleStrings> | undefined> | undefined,
): Record<string, Partial<LocaleStrings>> {
  const source = p && typeof p === 'object' ? p : d;
  const out: Record<string, Partial<LocaleStrings>> = {};
  for (const [locale, overrides] of Object.entries(source)) {
    const code = locale.trim().toLowerCase();
    if (code) out[code] = normalizeLocale(overrides);
  }
  return out;
}

/** Merge user-facing copy. */
function mergeStrings(d: StringsConfig, p: DeepPartial<StringsConfig> | undefined): StringsConfig {
  return {
    title: strOr(p?.title, d.title),
    message: strOr(p?.message, d.message),
    acceptAll: strOr(p?.acceptAll, d.acceptAll),
    rejectAll: strOr(p?.rejectAll, d.rejectAll),
    customize: strOr(p?.customize, d.customize),
    savePreferences: strOr(p?.savePreferences, d.savePreferences),
    downloadReceipt: strOr(p?.downloadReceipt, d.downloadReceipt),
    vendorsHeading: strOr(p?.vendorsHeading, d.vendorsHeading),
    preferencesTitle: strOr(p?.preferencesTitle, d.preferencesTitle),
    preferencesSubtitle: strOr(p?.preferencesSubtitle, d.preferencesSubtitle),
    alwaysOn: strOr(p?.alwaysOn, d.alwaysOn),
    onLabel: strOr(p?.onLabel, d.onLabel),
    preferencesNote: strOr(p?.preferencesNote, d.preferencesNote),
    closeLabel: strOr(p?.closeLabel, d.closeLabel),
    privacyPolicyLabel: strOr(p?.privacyPolicyLabel, d.privacyPolicyLabel),
    embedBlocked: strOr(p?.embedBlocked, d.embedBlocked),
    embedLoad: strOr(p?.embedLoad, d.embedLoad),
    privacyPolicyUrl: strOr(p?.privacyPolicyUrl, d.privacyPolicyUrl),
    categories: mergeCategoryStrings(d.categories, p?.categories),
    poweredByHidden: boolOr(p?.poweredByHidden, d.poweredByHidden),
    translations: mergeTranslations(d.translations, p?.translations),
    language: strOr(p?.language, d.language).trim().toLowerCase(),
  };
}

/** Normalize a single managed script entry. */
function normalizeScript(input: DeepPartial<ManagedScript>, index: number): ManagedScript {
  return {
    id: strOr(input.id, `script-${index}`),
    name: strOr(input.name, strOr(input.provider, 'Managed script')),
    provider: strOr(input.provider, ''),
    tagId: strOr(input.tagId, ''),
    purpose: strOr(input.purpose, ''),
    category: strOr(input.category, 'marketing'),
    type: oneOf(input.type, SCRIPT_TYPES, 'src'),
    value: strOr(input.value, ''),
    async: boolOr(input.async, true),
  };
}

/** Merge the managed scripts array (a provided array replaces defaults). */
function mergeScripts(d: ManagedScript[], p: DeepPartial<ManagedScript>[] | undefined): ManagedScript[] {
  if (!Array.isArray(p)) return d.map((s) => ({ ...s }));
  return p.map(normalizeScript);
}

/** Merge the preference-center config. */
function mergePreferenceCenter(
  d: PreferenceCenterConfig,
  p: DeepPartial<PreferenceCenterConfig> | undefined,
): PreferenceCenterConfig {
  return {
    showVendors: boolOr(p?.showVendors, d.showVendors),
    perVendorToggles: boolOr(p?.perVendorToggles, d.perVendorToggles),
  };
}

/** Merge advanced options. */
function mergeAdvanced(d: AdvancedConfig, p: DeepPartial<AdvancedConfig> | undefined): AdvancedConfig {
  return {
    customCss: strOr(p?.customCss, d.customCss),
    googleTagId: strOrNull(p?.googleTagId, d.googleTagId),
    floatingButton: boolOr(p?.floatingButton, d.floatingButton),
    floatingButtonPosition: oneOf(p?.floatingButtonPosition, FLOATING_POSITIONS, d.floatingButtonPosition),
  };
}

/** Merge license state. */
function mergeLicense(d: LicenseConfig, p: DeepPartial<LicenseConfig> | undefined): LicenseConfig {
  return {
    key: strOrNull(p?.key, d.key),
    tier: oneOf(p?.tier, TIERS, d.tier),
    whiteLabel: boolOr(p?.whiteLabel, d.whiteLabel),
    portalApiBaseUrl: strOr(p?.portalApiBaseUrl, d.portalApiBaseUrl ?? ''),
    tryPro: boolOr(p?.tryPro, d.tryPro ?? false),
  };
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Deep-merge a partial (possibly from an older schema version) onto
 * {@link DEFAULT_CONFIG}, filling every missing or invalid field so an old
 * embedded config never breaks a published site.
 *
 * Guarantees:
 * - PURE: does not mutate `partial` or {@link DEFAULT_CONFIG}; returns a fresh,
 *   fully-populated object every time.
 * - RUNTIME-SAFE: wrong-typed or unknown-enum values fall back to defaults
 *   rather than propagating; the `necessary` category is always required.
 * - MIGRATING: the returned `meta.schemaVersion` is always the current
 *   {@link CONFIG_SCHEMA_VERSION}.
 *
 * @param partial - Any subset of a config (e.g. parsed from embedded code).
 * @returns A complete, valid {@link CookieConsentConfig}.
 */
export function mergeConfig(partial: DeepPartial<CookieConsentConfig> = {}): CookieConsentConfig {
  const d = DEFAULT_CONFIG;
  const behavior = mergeBehavior(d.behavior, partial.behavior);
  return {
    meta: { schemaVersion: CONFIG_SCHEMA_VERSION, ...(partial.meta?.proTrial === true ? { proTrial: true } : {}) },
    categories: enforceOptInDefaults(mergeCategories(d.categories, partial.categories), behavior.consentModel),
    consentMode: mergeConsentMode(d.consentMode, partial.consentMode),
    behavior,
    geo: mergeGeo(d.geo, partial.geo),
    analytics: mergeAnalytics(d.analytics, partial.analytics),
    receipts: mergeReceipts(d.receipts, partial.receipts),
    preferenceCenter: mergePreferenceCenter(d.preferenceCenter, partial.preferenceCenter),
    abTest: mergeAbTest(d.abTest, partial.abTest),
    banner: mergeBanner(d.banner, partial.banner),
    theme: mergeTheme(d.theme, partial.theme),
    strings: mergeStrings(d.strings, partial.strings),
    scripts: mergeScripts(d.scripts, partial.scripts),
    advanced: mergeAdvanced(d.advanced, partial.advanced),
    license: mergeLicense(d.license, partial.license),
  };
}

/**
 * Serialize a config to compact JSON for embedding into injected custom code.
 * Pure; does not mutate the input.
 *
 * @param config - The config to serialize.
 * @returns A compact (no-whitespace) JSON string.
 */
export function serialize(config: CookieConsentConfig): string {
  return JSON.stringify(config);
}

/**
 * The config as it may appear on a PUBLISHED page: the editor-only license
 * fields are stripped. The license key must never ship in page source (anyone
 * could copy it and spend the owner's site slots), and the runtime ignores the
 * injected tier anyway — it verifies a domain-scoped signed token at boot. Only
 * the optional `portalApiBaseUrl` override survives. Pure.
 *
 * @param config - The editor config.
 * @returns A copy safe to embed in public HTML / serve to visitors.
 */
export function toPublishedConfig(config: CookieConsentConfig): CookieConsentConfig {
  const meta = { schemaVersion: config.meta.schemaVersion };
  // Free + trying Pro on staging: publish the Pro settings, marked, so the
  // runtime keeps them to staging/preview hosts (plan P4 #2).
  if (!isPaidTier(config.license.tier) && config.license.tryPro) {
    return sanitizeForPublish(stripLicense({ ...config, meta: { ...meta, proTrial: true } }));
  }
  return sanitizeForPublish(stripLicense(applyPlanLimits({ ...config, meta })));
}

/**
 * Remove the editor-only license fields from a config (see
 * {@link toPublishedConfig}). Use this on its own only for a config that has
 * ALREADY been through {@link toPublishedConfig} — its tier is gone, so running
 * the plan limits again would wrongly cut a paid site down to the free plan.
 */
export function stripLicense(config: CookieConsentConfig): CookieConsentConfig {
  return { ...config, license: { ...config.license, key: null, tier: "trial", whiteLabel: false, tryPro: false } };
}

/** Whether a license tier is a paid plan (every paid plan unlocks every feature). */
export function isPaidTier(tier: LicenseTier): boolean {
  return tier !== 'trial';
}

/**
 * Cut a config down to what its plan includes, so a site can only ever publish
 * features it is entitled to. Paid tiers pass through untouched. The free plan
 * keeps consent, Consent Mode and script blocking in the standard bottom-bar
 * design, and loses every paid feature: layouts, themes and custom CSS,
 * geo-targeting, the preference-center vendor list, extra languages, A/B tests,
 * consent analytics and the floating reopen button.
 *
 * Applied at publish time only — the editor keeps the stored config intact, so
 * upgrading brings a saved design straight back. Pure.
 *
 * @param config - The editor config (its `license.tier` decides the plan).
 * @returns The config limited to its plan.
 */
/** Category ids the free plan may use; adding your own categories is paid. */
export const STANDARD_CATEGORY_IDS: readonly string[] = DEFAULT_CATEGORIES.map((c) => c.id);

/** Consentful's own brand colours: the free plan's branded bottom bar. */
export const FREE_BRAND_THEME: ThemeConfig = {
  accent: '#4b23d3',
  mode: 'light',
  borderRadius: 12,
  fontFamily: 'inherit',
};

/**
 * The free plan's banner: Consentful's branded bottom bar, in English, with the
 * standard wording and the standard categories (any the site switched off stay
 * off). Only the privacy policy link is the site's own. Everything compliance
 * needs is untouched: Reject all, category choices, Consent Mode, script blocking.
 * Used when a free site publishes ({@link applyPlanLimits}) and again by the
 * runtime on a live domain without a paid licence, so a hand-edited published
 * config can't unlock paid presentation.
 */
export function freePlanBanner(config: CookieConsentConfig): CookieConsentConfig {
  const base = DEFAULT_CONFIG.strings;
  return {
    ...config,
    categories: config.categories.filter((c) => STANDARD_CATEGORY_IDS.includes(c.id)),
    banner: { ...config.banner, layout: 'bar', overlay: false },
    theme: { ...FREE_BRAND_THEME },
    strings: {
      ...base,
      categories: { ...base.categories },
      privacyPolicyUrl: config.strings.privacyPolicyUrl,
      poweredByHidden: false,
      translations: {},
      language: 'en',
    },
    advanced: { ...config.advanced, customCss: '', floatingButton: false },
  };
}

export function applyPlanLimits(config: CookieConsentConfig): CookieConsentConfig {
  if (isPaidTier(config.license.tier)) return config;
  const { behavior } = config;
  return {
    ...freePlanBanner(config),
    behavior: {
      ...behavior,
      consentModel: behavior.consentModel === 'auto' ? 'opt-in' : behavior.consentModel,
      showMode: behavior.showMode === 'by-region' ? 'eu-only' : behavior.showMode,
    },
    geo: { ...config.geo, endpoint: '' },
    analytics: { ...config.analytics, endpoint: '' },
    preferenceCenter: { ...DEFAULT_CONFIG.preferenceCenter },
    abTest: { enabled: false, variants: [] },
  };
}

/**
 * Parse a serialized config back into a complete, valid {@link CookieConsentConfig}.
 * Runs the result through {@link mergeConfig}, so missing fields are filled and
 * older schemas are migrated. On malformed JSON it returns a fresh default
 * config rather than throwing, so a corrupt embed can never break a live site.
 *
 * @param str - A string previously produced by {@link serialize} (or legacy).
 * @returns A complete, valid config.
 */
export function parse(str: string): CookieConsentConfig {
  let raw: unknown;
  try {
    raw = JSON.parse(str);
  } catch {
    return mergeConfig();
  }
  const partial: DeepPartial<CookieConsentConfig> =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? (raw as DeepPartial<CookieConsentConfig>)
      : {};
  return mergeConfig(partial);
}
