/**
 * The Consentful editor model.
 *
 * The design mock is authored against a flat `cfg` object; the plugin's real
 * state is the shared {@link CookieConsentConfig}. This module maps between the
 * two (pure {@link toCfg}) and exposes a {@link useConsentful} hook that returns
 * the derived `cfg` plus every action the UI needs — each action translating a
 * design-shaped edit into an immutable {@link CookieConsentConfig} update that
 * flows through the existing settings engine (debounced save + loader re-inject).
 */

import { useCallback, useMemo } from "react"

import { useOptionalHost } from "./host"
import { DEFAULT_TCF, findBannerTheme } from "@framer-cookie-consent/shared"
import { useSettingsContext } from "./settings-context"
import {
  applyPlanLimits,
  CONSENT_LOG_URL,
  enforceOptInDefaults,
  TRACKER_CATEGORY_LABEL,
  TRACKER_CATEGORY_SIGNALS,
  type AbVariant,
  type BannerLayout,
  type BannerPosition,
  type ConsentModel,
  type ConsentModeSignal,
  type CookieConsentConfig,
  type DetectedTracker,
  type FloatingButtonPosition,
  type LocaleStrings,
  type ManagedScript,
  type ScriptType,
  type ShowRegion,
  type ThemeMode,
  type TrackerCategoryId,
} from "@framer-cookie-consent/shared"

/* -------------------------------------------------------------------------- */
/* Design-shaped view model                                                   */
/* -------------------------------------------------------------------------- */

/** When the banner shows, in the design's vocabulary. */
export type ShowWhen = "all" | "eea" | "geo"

/** A consent category in the design's shape. */
export interface CfgCategory {
  id: string
  name: string
  desc: string
  signals: string[]
  /** Toggle starts on (opt-out default). */
  enabled: boolean
  /** Required / always-on. */
  locked: boolean
}

/** A managed script in the design's shape. */
export interface CfgScript {
  name: string
  /** Vendor tag id (design calls this `id`). Display-only, optional. */
  id: string
  /** How the script is delivered: an external `src` URL or an `inline` snippet. */
  type: ScriptType
  /**
   * The actual payload the runtime blocks + injects: the full `src` URL for a
   * `src` script, or the inline code body for an `inline` script. This is what
   * the script blocker turns into a real, executable `<script>` after consent.
   */
  value: string
  cat: string
  /**
   * Visitor-facing one-line purpose, shown in the preference center's per-vendor
   * list (Phase 4.2). Empty falls back to the provider host, so it is optional.
   */
  purpose: string
}

/**
 * Best-effort display host for a `src` script (e.g. `googletagmanager.com` from
 * a full URL). Returns the trimmed value unchanged when it isn't a parseable
 * URL, and `""` for inline scripts (which have no host).
 */
export function scriptHost(script: Pick<CfgScript, "type" | "value">): string {
  if (script.type !== "src") return ""
  const v = script.value.trim()
  if (!v) return ""
  try {
    return new URL(v).host
  } catch {
    return v.replace(/^https?:\/\//, "").replace(/\/.*$/, "")
  }
}

/** The flat configuration the Consentful UI edits. */
/**
 * One A/B banner variant in the design's flat shape. The five override fields
 * are "inherit when empty": a blank string (or `""` layout) means the variant
 * uses the base config's value, so authoring a variant only means filling the
 * bits you want to differ. Maps to the shared {@link AbVariant} (copy → `strings`,
 * layout → `banner`) on write.
 */
export interface CfgVariant {
  /** Stable id used to bucket visitors + tag analytics (e.g. `'A'`). */
  id: string
  /** Human label shown in the editor and Insights dashboard. */
  label: string
  /** Relative traffic weight (≥ 0). */
  weight: number
  /** Override for the banner heading (empty = inherit base). */
  heading: string
  /** Override for the banner body copy (empty = inherit base). */
  body: string
  /** Override for the accept-all label (empty = inherit base). */
  acceptLabel: string
  /** Override for the reject-all label (empty = inherit base). */
  rejectLabel: string
  /** Override for the banner layout (`""` = inherit base). */
  layout: BannerLayout | ""
}

export interface Cfg {
  accent: string
  radius: number
  layout: BannerLayout
  position: BannerPosition
  overlay: boolean
  theme: ThemeMode
  heading: string
  body: string
  acceptLabel: string
  rejectLabel: string
  manageLabel: string
  saveLabel: string
  privacyLabel: string
  prefsTitle: string
  prefsSubtitle: string
  alwaysOnLabel: string
  onLabel: string
  prefsNote: string
  closeLabel: string
  vendorsHeading: string
  receiptLabel: string
  /** Placeholder text on a blocked embed (`{service}` = provider name). */
  embedText: string
  /** Button on a blocked embed's placeholder. */
  embedButton: string
  /** Language the base copy is written in (`""` = the page's `<html lang>`). */
  copyLanguage: string
  privacyUrl: string
  showWhen: ShowWhen
  /** Regions that see the banner when `showWhen` is `geo` (Pro). */
  showRegions: ShowRegion[]
  /**
   * The consent model to enforce: GDPR opt-in, CCPA-style opt-out (implied
   * consent), or region-aware `auto` (opt-in in regulated regions, opt-out
   * elsewhere).
   */
  consentModel: ConsentModel
  /** Accurate geo endpoint URL (Pro); empty = free time-zone heuristic. */
  geoEndpoint: string
  /** Consent analytics endpoint URL (Pro); empty = disabled. */
  analyticsEndpoint: string
  /** Cloud consent log (Pro, P3 #5): receipts go to the portal. */
  consentLog: boolean
  expiryDays: number
  waitForUpdate: number
  respectDNT: boolean
  /** Honour a Global Privacy Control signal as an opt-out of ad/marketing. */
  respectGPC: boolean
  /** Show a small confirmation badge when a GPC opt-out is auto-applied. */
  gpcBadge: boolean
  hideAfter: boolean
  reloadOnChange: boolean
  /** Show a floating "cookie settings" button so visitors can reopen/withdraw. */
  floatingButton: boolean
  /** Corner the floating button sits in. */
  floatingButtonPos: FloatingButtonPosition
  consentMode: boolean
  urlPassthrough: boolean
  /**
   * Optional Google tag id (e.g. `G-XXXX` / `GT-XXXX`). When set, the runtime
   * loads gtag.js itself — blocked until consent. Empty = don't manage gtag.
   */
  googleTagId: string
  /** Consent Mode implementation for that tag (Tier B #10). */
  consentModeImpl: "basic" | "advanced"
  /** Server-side GTM tagging server URL ("" = Google's servers). */
  serverContainerUrl: string
  /** IAB TCF v2.3 (Tier B #7): off by default. */
  tcfEnabled: boolean
  /** IAB CMP id ("0" until registered). */
  tcfCmpId: string
  /** GVL version the vendor ids come from. */
  tcfVendorListVersion: string
  /** GVL vendor ids, comma separated. */
  tcfVendorIds: string
  /** Publisher country, two letters. */
  tcfPublisherCC: string
  /** Pro: raw CSS appended last so it overrides the generated banner styles. */
  customCss: string
  licenseKey: string
  plan: "free" | "pro"
  /** Free user trying every Pro control on staging (plan P4 #2). */
  tryPro: boolean
  categories: CfgCategory[]
  scripts: CfgScript[]
  /** Locale codes that have translation overrides (Pro multi-language). */
  languages: string[]
  /** A/B consent-rate test on (Pro). Needs ≥2 variants to actually run. */
  abTestEnabled: boolean
  /** The A/B banner variants under test (Phase 4.1). */
  abVariants: CfgVariant[]
  /** Preference center: list the individual vendors under each category (Phase 4.2). */
  showVendors: boolean
  /** Preference center: give each listed vendor its own on/off switch. */
  perVendorToggles: boolean
  /** Hold YouTube, Maps and other third-party embeds until consent. */
  blockEmbeds: boolean
  /** Category that unblocks detected embeds. */
  embedCategory: string
}

/** Design text-field keys that map to a translatable {@link LocaleStrings} field. */
export type LocalizableFieldKey =
  | "heading"
  | "body"
  | "acceptLabel"
  | "rejectLabel"
  | "manageLabel"
  | "saveLabel"
  | "privacyLabel"
  | "prefsTitle"
  | "prefsSubtitle"
  | "alwaysOnLabel"
  | "onLabel"
  | "prefsNote"
  | "closeLabel"
  | "vendorsHeading"
  | "receiptLabel"
  | "embedText"
  | "embedButton"

/** Map a design text-field key to its (string-valued) {@link LocaleStrings} field. */
export const LOCALE_FIELD_MAP: Record<LocalizableFieldKey, Exclude<keyof LocaleStrings, "categories">> = {
  heading: "title",
  body: "message",
  acceptLabel: "acceptAll",
  rejectLabel: "rejectAll",
  manageLabel: "customize",
  saveLabel: "savePreferences",
  privacyLabel: "privacyPolicyLabel",
  prefsTitle: "preferencesTitle",
  prefsSubtitle: "preferencesSubtitle",
  alwaysOnLabel: "alwaysOn",
  onLabel: "onLabel",
  prefsNote: "preferencesNote",
  closeLabel: "closeLabel",
  vendorsHeading: "vendorsHeading",
  receiptLabel: "downloadReceipt",
  embedText: "embedBlocked",
  embedButton: "embedLoad",
}

/** Languages offered in the pickers (code → English name) — every one has a built-in pack. */
export const COMMON_LANGUAGES: Array<[string, string]> = [
  ["de", "German"],
  ["fr", "French"],
  ["es", "Spanish"],
  ["it", "Italian"],
  ["pt", "Portuguese"],
  ["nl", "Dutch"],
  ["pl", "Polish"],
  ["sv", "Swedish"],
  ["da", "Danish"],
  ["fi", "Finnish"],
  ["no", "Norwegian"],
  ["cs", "Czech"],
  ["pt-br", "Portuguese (Brazil)"],
  ["sk", "Slovak"],
  ["hu", "Hungarian"],
  ["ro", "Romanian"],
  ["el", "Greek"],
  ["bg", "Bulgarian"],
  ["hr", "Croatian"],
  ["sl", "Slovenian"],
  ["et", "Estonian"],
  ["lv", "Latvian"],
  ["lt", "Lithuanian"],
  ["tr", "Turkish"],
  ["uk", "Ukrainian"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["zh", "Chinese (Simplified)"],
  ["zh-hant", "Chinese (Traditional)"],
]

/** English display name for a locale code, falling back to the upper-cased code. */
export function languageName(code: string): string {
  const hit = COMMON_LANGUAGES.find(([c]) => c === code)
  return hit ? hit[1] : code.toUpperCase()
}

/* -------------------------------------------------------------------------- */
/* Category presentation tables (from the design)                             */
/* -------------------------------------------------------------------------- */

/** Accent colour per well-known category (falls back to a neutral grey). */
export const CAT_COLOR: Record<string, string> = {
  necessary: "#6B7280",
  analytics: "#2F6FED",
  marketing: "#8B5CF6",
  preferences: "#E8973A",
}
/** Short display name per well-known category. */
export const CAT_NAME: Record<string, string> = {
  necessary: "Necessary",
  analytics: "Analytics",
  marketing: "Marketing",
  preferences: "Preferences",
}
/** Icon (Material Symbols ligature) per well-known category. */
export const CAT_ICON: Record<string, string> = {
  necessary: "shield",
  analytics: "monitoring",
  marketing: "ads_click",
  preferences: "settings",
}

export const catColor = (id: string): string => CAT_COLOR[id] ?? "#6B7280"
export const catIcon = (id: string): string => CAT_ICON[id] ?? "category"

/* -------------------------------------------------------------------------- */
/* Mapping: config <-> cfg                                                    */
/* -------------------------------------------------------------------------- */

const SHOW_WHEN_TO_MODE = { all: "everywhere", eea: "eu-only", geo: "by-region" } as const
const MODE_TO_SHOW_WHEN = { everywhere: "all", "eu-only": "eea", "by-region": "geo" } as const

/** Derive the design `cfg` from the canonical config. Pure. */
export function toCfg(c: CookieConsentConfig): Cfg {
  return {
    accent: c.theme.accent,
    radius: c.theme.borderRadius,
    layout: c.banner.layout,
    position: c.banner.position,
    overlay: c.banner.overlay,
    theme: c.theme.mode,
    heading: c.strings.title,
    body: c.strings.message,
    acceptLabel: c.strings.acceptAll,
    rejectLabel: c.strings.rejectAll,
    manageLabel: c.strings.customize,
    saveLabel: c.strings.savePreferences,
    privacyLabel: c.strings.privacyPolicyLabel,
    prefsTitle: c.strings.preferencesTitle,
    prefsSubtitle: c.strings.preferencesSubtitle,
    alwaysOnLabel: c.strings.alwaysOn,
    onLabel: c.strings.onLabel,
    prefsNote: c.strings.preferencesNote,
    closeLabel: c.strings.closeLabel,
    vendorsHeading: c.strings.vendorsHeading,
    receiptLabel: c.strings.downloadReceipt,
    embedText: c.strings.embedBlocked,
    embedButton: c.strings.embedLoad,
    copyLanguage: c.strings.language,
    privacyUrl: c.strings.privacyPolicyUrl,
    showWhen: MODE_TO_SHOW_WHEN[c.behavior.showMode],
    showRegions: [...c.behavior.showRegions],
    consentModel: c.behavior.consentModel,
    geoEndpoint: c.geo.endpoint,
    analyticsEndpoint: c.analytics.endpoint,
    consentLog: c.receipts.enabled && c.receipts.endpoint === CONSENT_LOG_URL,
    expiryDays: c.behavior.consentExpiryDays,
    waitForUpdate: c.consentMode.waitForUpdateMs,
    respectDNT: c.behavior.respectDoNotTrack,
    respectGPC: c.behavior.respectGpc,
    gpcBadge: c.behavior.gpcShowBadge,
    hideAfter: c.behavior.hideAfterChoice,
    reloadOnChange: c.behavior.reloadOnChange,
    floatingButton: c.advanced.floatingButton,
    floatingButtonPos: c.advanced.floatingButtonPosition,
    consentMode: c.consentMode.enableConsentMode,
    urlPassthrough: c.consentMode.enableUrlPassthrough,
    googleTagId: c.advanced.googleTagId ?? "",
    consentModeImpl: c.consentMode.implementation === "advanced" ? "advanced" : "basic",
    serverContainerUrl: c.consentMode.serverContainerUrl ?? "",
    tcfEnabled: c.consentMode.tcf?.enabled ?? false,
    tcfCmpId: String(c.consentMode.tcf?.cmpId ?? 0),
    tcfVendorListVersion: String(c.consentMode.tcf?.vendorListVersion ?? 0),
    tcfVendorIds: (c.consentMode.tcf?.vendorIds ?? []).join(", "),
    tcfPublisherCC: c.consentMode.tcf?.publisherCC ?? "AA",
    customCss: c.advanced.customCss,
    licenseKey: c.license.key ?? "",
    // Editor hint only: the portal activation writes the tier; the published
    // runtime re-derives entitlement from a domain-scoped signed token.
    plan: c.license.tier === "trial" ? "free" : "pro",
    tryPro: c.license.tryPro === true,
    categories: c.categories.map((cat) => ({
      id: cat.id,
      name: cat.label,
      desc: cat.description,
      signals: [...cat.signals],
      enabled: cat.required || (c.behavior.consentModel !== "opt-in" && cat.defaultEnabled),
      locked: cat.required,
    })),
    scripts: c.scripts.map((s) => ({ name: s.name, id: s.tagId, type: s.type, value: s.value, cat: s.category, purpose: s.purpose })),
    languages: Object.keys(c.strings.translations),
    abTestEnabled: c.abTest.enabled,
    abVariants: c.abTest.variants.map((v) => ({
      id: v.id,
      label: v.label,
      weight: v.weight,
      heading: v.strings.title ?? "",
      body: v.strings.message ?? "",
      acceptLabel: v.strings.acceptAll ?? "",
      rejectLabel: v.strings.rejectAll ?? "",
      layout: v.banner.layout ?? "",
    })),
    showVendors: c.preferenceCenter.showVendors,
    perVendorToggles: c.preferenceCenter.perVendorToggles,
    blockEmbeds: c.behavior.blockEmbeds,
    embedCategory: c.behavior.embedCategory,
  }
}

/**
 * Write the design A/B variants back into the canonical config. Pure; exported
 * for tests. Empty override fields are DROPPED (so the shared engine inherits the
 * base for them), ids are defaulted to `V1`, `V2`, … and weights are floored at 0.
 * Only copy + layout are emitted here — the schema's compliance-neutral variant
 * contract means these can never change what the banner blocks.
 */
export function applyAbTest(prev: CookieConsentConfig, enabled: boolean, variants: CfgVariant[]): CookieConsentConfig {
  const next: AbVariant[] = variants.map((v, i) => {
    const strings: AbVariant["strings"] = {}
    if (v.heading.trim()) strings.title = v.heading
    if (v.body.trim()) strings.message = v.body
    if (v.acceptLabel.trim()) strings.acceptAll = v.acceptLabel
    if (v.rejectLabel.trim()) strings.rejectAll = v.rejectLabel
    const banner: AbVariant["banner"] = {}
    if (v.layout) banner.layout = v.layout
    return {
      id: v.id.trim() || `V${i + 1}`,
      label: v.label,
      weight: Number.isFinite(v.weight) && v.weight >= 0 ? v.weight : 1,
      strings,
      banner,
      theme: {},
    }
  })
  return { ...prev, abTest: { enabled, variants: next } }
}

/** Write the design categories back into the canonical config. Pure; exported for tests. */
export function applyCategories(prev: CookieConsentConfig, cats: CfgCategory[]): CookieConsentConfig {
  const strings = { ...prev.strings.categories }
  for (const cat of cats) {
    strings[cat.id] = { label: cat.name, description: cat.desc }
  }
  return {
    ...prev,
    categories: cats.map((cat) => ({
      id: cat.id,
      label: cat.name,
      description: cat.desc,
      required: cat.locked,
      // Opt-in: an optional category never starts on (no pre-ticked boxes).
      defaultEnabled: cat.locked ? true : prev.behavior.consentModel !== "opt-in" && cat.enabled,
      signals: cat.signals as ConsentModeSignal[],
    })),
    strings: { ...prev.strings, categories: strings },
  }
}

/** Write the design scripts back into the canonical config. Pure; exported for tests. */
export function applyScripts(prev: CookieConsentConfig, scripts: CfgScript[]): CookieConsentConfig {
  return {
    ...prev,
    scripts: scripts.map((s, i) => {
      const existing = prev.scripts[i]
      const value = s.value.trim()
      return {
        id: existing?.id ?? `script-${Date.now()}-${i}`,
        name: s.name,
        // `provider` is a display-only domain; derive it from a `src` URL and
        // leave it blank for inline snippets (they have no host).
        provider: scriptHost(s),
        tagId: s.id,
        purpose: s.purpose,
        category: s.cat,
        type: s.type,
        value,
        async: existing?.async ?? true,
      }
    }),
  }
}

/** One-line description used when the scanner has to create a category. */
const TRACKER_CATEGORY_DESC: Record<TrackerCategoryId, string> = {
  analytics: "Helps us understand how visitors use the site.",
  marketing: "Used to deliver relevant ads and measure campaigns.",
  preferences: "Remembers choices like language and region.",
}

/**
 * True when `t` is already represented in `scripts` — matched by payload URL
 * (case-insensitive) or by a non-empty vendor tag id. Used to avoid adding the
 * same tracker twice across repeated scans.
 */
export function trackerAlreadyManaged(
  scripts: Pick<ManagedScript, "value" | "tagId">[],
  t: Pick<DetectedTracker, "value" | "tagId">,
): boolean {
  const value = t.value.trim().toLowerCase()
  return scripts.some(
    (s) =>
      (value.length > 0 && s.value.trim().toLowerCase() === value) ||
      (t.tagId.length > 0 && s.tagId === t.tagId),
  )
}

/**
 * Write detected trackers into the config as managed scripts. Pure; exported for
 * tests. For each tracker it (a) ensures the proposed consent category exists —
 * creating it with the standard label/signals when the user has removed it — and
 * (b) appends a gated {@link ManagedScript}, skipping duplicates and any tracker
 * with no usable payload (an inline-only match we couldn't turn into a URL).
 */
export function applyDetectedTrackers(
  prev: CookieConsentConfig,
  trackers: DetectedTracker[],
): CookieConsentConfig {
  let next = prev

  // 1. Ensure every proposed category exists (dedupe the ones we need to add).
  const existing = new Set(next.categories.map((c) => c.id))
  const missing: TrackerCategoryId[] = []
  for (const t of trackers) {
    if (!existing.has(t.category) && !missing.includes(t.category)) missing.push(t.category)
  }
  if (missing.length) {
    const strings = { ...next.strings.categories }
    const added = missing.map((id) => {
      const label = TRACKER_CATEGORY_LABEL[id]
      const description = TRACKER_CATEGORY_DESC[id]
      strings[id] = { label, description }
      return {
        id,
        label,
        description,
        required: false,
        // Mirror the built-in presets: every optional category starts off.
        defaultEnabled: false,
        signals: [...TRACKER_CATEGORY_SIGNALS[id]],
      }
    })
    next = {
      ...next,
      categories: [...next.categories, ...added],
      strings: { ...next.strings, categories: strings },
    }
  }

  // 2. Append a managed script per new tracker, skipping duplicates + empties.
  const scripts = [...next.scripts]
  trackers.forEach((t, i) => {
    const value = t.value.trim()
    if (!value) return
    if (trackerAlreadyManaged(scripts, t)) return
    scripts.push({
      id: `script-${Date.now()}-${i}`,
      name: t.name,
      provider: t.provider,
      tagId: t.tagId,
      purpose: "",
      category: t.category,
      type: t.type,
      value,
      async: true,
    })
  })
  if (scripts.length !== next.scripts.length) next = { ...next, scripts }

  return next
}

/* -------------------------------------------------------------------------- */
/* Presets                                                                     */
/* -------------------------------------------------------------------------- */

/** Optional category presets offered in the Categories empty state. */
export const PRESETS: Record<string, CfgCategory> = {
  analytics: {
    id: "analytics",
    name: "Analytics",
    desc: "Helps us understand how visitors use the site.",
    signals: ["analytics_storage"],
    enabled: true,
    locked: false,
  },
  marketing: {
    id: "marketing",
    name: "Marketing",
    desc: "Used to deliver relevant ads and measure campaigns.",
    signals: ["ad_storage", "ad_user_data", "ad_personalization"],
    enabled: false,
    locked: false,
  },
  preferences: {
    id: "preferences",
    name: "Preferences",
    desc: "Remembers choices like language and region.",
    signals: ["functionality_storage"],
    enabled: false,
    locked: false,
  },
}

/* -------------------------------------------------------------------------- */
/* Hook                                                                        */
/* -------------------------------------------------------------------------- */

/** Everything the Consentful UI needs to read and mutate the configuration. */
export interface ConsentfulModel {
  cfg: Cfg
  /**
   * Whether Pro controls are usable: a paid plan, or a free site trying Pro on
   * staging (plan P4 #2; not on hosts that turn the staging trial off).
   */
  canUsePro: boolean
  /**
   * What the site will actually show: `cfg` on paid plans; on the free plan the
   * Consentful-branded English bottom bar with the standard wording that free
   * sites publish. The preview and the locked free-plan fields render this.
   */
  previewCfg: Cfg
  /** Save/sync status from the settings engine. */
  status: string
  error: string | null
  /* scalar setters */
  set: <K extends keyof Cfg>(key: K, value: Cfg[K]) => void
  toggle: (key: keyof Cfg) => void
  /* category ops */
  toggleCat: (id: string) => void
  deleteCat: (id: string) => void
  addPreset: (id: string) => void
  /** Apply a gallery theme (Tier C #11): colours, corners, font, layout, position. */
  applyTheme: (id: string) => void
  createCategory: (draft: { name: string; desc: string; signals: string[]; required: boolean }) => void
  /* script ops */
  deleteScript: (index: number) => void
  createScript: (draft: { name: string; type: ScriptType; value: string; id: string; cat: string; purpose?: string }) => void
  /** Add trackers found by the site scanner (creates missing categories, dedupes). */
  addDetectedTrackers: (trackers: DetectedTracker[]) => void
  /* translation ops (Pro multi-language) */
  addLanguage: (code: string) => void
  removeLanguage: (code: string) => void
  /** Read a locale's override for a design field (empty string when unset). */
  localeValue: (locale: string, key: LocalizableFieldKey) => string
  /** Write a locale's override for a design field (empty clears it). */
  setLocaleValue: (locale: string, key: LocalizableFieldKey, value: string) => void
  /** Read a category's copy: the base text (`locale` `""`) or a locale's override (`""` when unset). */
  categoryText: (locale: string, id: string, field: "label" | "description") => string
  /** Write a category's copy for the base text or a locale (an empty override clears it). */
  setCategoryText: (locale: string, id: string, field: "label" | "description", value: string) => void
  /* A/B testing ops (Phase 4.1) */
  /** Turn the A/B consent-rate test on/off. */
  setAbEnabled: (enabled: boolean) => void
  /** Transform the A/B variant list (add / edit / remove). */
  setAbVariants: (fn: (variants: CfgVariant[]) => CfgVariant[]) => void
}

/** Section of {@link Cfg} that maps to a scalar config field. */
type ScalarKey = Exclude<keyof Cfg, "categories" | "scripts">

/** Apply one scalar cfg edit onto the canonical config. */
function applyScalar(prev: CookieConsentConfig, key: ScalarKey, value: unknown): CookieConsentConfig {
  const next: CookieConsentConfig = { ...prev }
  // Every localizable copy field maps 1:1 onto a strings key.
  if (key in LOCALE_FIELD_MAP) {
    next.strings = { ...prev.strings, [LOCALE_FIELD_MAP[key as LocalizableFieldKey]]: value as string }
    return next
  }
  switch (key) {
    case "copyLanguage":
      next.strings = { ...prev.strings, language: (value as string).trim().toLowerCase() }
      break
    case "accent":
      next.theme = { ...prev.theme, accent: value as string }
      break
    case "radius":
      next.theme = { ...prev.theme, borderRadius: value as number }
      break
    case "theme":
      next.theme = { ...prev.theme, mode: value as ThemeMode }
      break
    case "layout":
      next.banner = { ...prev.banner, layout: value as BannerLayout }
      break
    case "position":
      next.banner = { ...prev.banner, position: value as BannerPosition }
      break
    case "overlay":
      next.banner = { ...prev.banner, overlay: value as boolean }
      break
    case "privacyUrl":
      next.strings = { ...prev.strings, privacyPolicyUrl: value as string }
      break
    case "showWhen":
      next.behavior = { ...prev.behavior, showMode: SHOW_WHEN_TO_MODE[value as ShowWhen] }
      break
    case "showRegions":
      next.behavior = { ...prev.behavior, showRegions: value as ShowRegion[] }
      break
    case "consentModel":
      next.behavior = { ...prev.behavior, consentModel: value as ConsentModel }
      next.categories = enforceOptInDefaults(prev.categories, value as ConsentModel)
      break
    case "geoEndpoint":
      next.geo = { ...prev.geo, endpoint: value as string }
      break
    case "analyticsEndpoint":
      next.analytics = { ...prev.analytics, endpoint: value as string }
      break
    case "consentLog":
      // On: receipts on + sent to the portal. Off: receipts stay on the device.
      next.receipts = value ? { ...prev.receipts, enabled: true, endpoint: CONSENT_LOG_URL } : { ...prev.receipts, endpoint: "" }
      break
    case "expiryDays":
      next.behavior = { ...prev.behavior, consentExpiryDays: value as number }
      break
    case "respectDNT":
      next.behavior = { ...prev.behavior, respectDoNotTrack: value as boolean }
      break
    case "respectGPC":
      next.behavior = { ...prev.behavior, respectGpc: value as boolean }
      break
    case "gpcBadge":
      next.behavior = { ...prev.behavior, gpcShowBadge: value as boolean }
      break
    case "blockEmbeds":
      next.behavior = { ...prev.behavior, blockEmbeds: value as boolean }
      break
    case "embedCategory":
      next.behavior = { ...prev.behavior, embedCategory: value as string }
      break
    case "hideAfter":
      next.behavior = { ...prev.behavior, hideAfterChoice: value as boolean }
      break
    case "reloadOnChange":
      next.behavior = { ...prev.behavior, reloadOnChange: value as boolean }
      break
    case "floatingButton":
      next.advanced = { ...prev.advanced, floatingButton: value as boolean }
      break
    case "floatingButtonPos":
      next.advanced = { ...prev.advanced, floatingButtonPosition: value as FloatingButtonPosition }
      break
    case "googleTagId": {
      const id = (value as string).trim()
      next.advanced = { ...prev.advanced, googleTagId: id || null }
      break
    }
    case "customCss":
      next.advanced = { ...prev.advanced, customCss: value as string }
      break
    case "showVendors":
      next.preferenceCenter = { ...prev.preferenceCenter, showVendors: value as boolean }
      break
    case "perVendorToggles":
      next.preferenceCenter = { ...prev.preferenceCenter, perVendorToggles: value as boolean }
      break
    case "waitForUpdate":
      next.consentMode = { ...prev.consentMode, waitForUpdateMs: value as number }
      break
    case "consentMode":
      next.consentMode = { ...prev.consentMode, enableConsentMode: value as boolean }
      break
    case "urlPassthrough":
      next.consentMode = { ...prev.consentMode, enableUrlPassthrough: value as boolean }
      break
    case "consentModeImpl":
      next.consentMode = { ...prev.consentMode, implementation: value === "advanced" ? "advanced" : "basic" }
      break
    case "serverContainerUrl":
      // Kept as typed while editing; the schema keeps only a valid https origin.
      next.consentMode = { ...prev.consentMode, serverContainerUrl: (value as string).trim() || null }
      break
    case "tcfEnabled":
    case "tcfCmpId":
    case "tcfVendorListVersion":
    case "tcfVendorIds":
    case "tcfPublisherCC": {
      const t = { ...DEFAULT_TCF, ...prev.consentMode.tcf }
      const n = (v: unknown, max: number) => Math.min(max, Math.max(0, parseInt(String(v), 10) || 0))
      if (key === "tcfEnabled") t.enabled = value as boolean
      if (key === "tcfCmpId") t.cmpId = n(value, 4095)
      if (key === "tcfVendorListVersion") t.vendorListVersion = n(value, 4095)
      if (key === "tcfVendorIds")
        t.vendorIds = [...new Set(String(value).split(/[^0-9]+/).map((x) => parseInt(x, 10)).filter((x) => x >= 1 && x <= 65535))].sort((a, b) => a - b)
      if (key === "tcfPublisherCC") t.publisherCC = /^[A-Za-z]{2}$/.test(String(value).trim()) ? String(value).trim().toUpperCase() : "AA"
      next.consentMode = { ...prev.consentMode, tcf: t }
      break
    }
    case "licenseKey":
      next.license = { ...prev.license, key: (value as string) || null }
      break
    case "tryPro":
      next.license = { ...prev.license, tryPro: value as boolean }
      break
    case "plan": {
      const pro = value === "pro"
      next.license = { ...prev.license, tier: pro ? "pro" : "trial", whiteLabel: pro }
      break
    }
    default:
      break
  }
  return next
}

/** Read the config and return the design-shaped model + all mutating actions. */
export function useConsentful(): ConsentfulModel {
  const { config, status, error, update } = useSettingsContext()
  const cfg = useMemo(() => toCfg(config), [config])
  const host = useOptionalHost()
  const canUsePro = cfg.plan === "pro" || (cfg.tryPro && host?.stagingTrial !== false)
  const previewCfg = useMemo(() => (canUsePro ? cfg : toCfg(applyPlanLimits(config))), [canUsePro, cfg, config])

  const set = useCallback<ConsentfulModel["set"]>(
    (key, value) => {
      update((prev) => applyScalar(prev, key as ScalarKey, value))
    },
    [update],
  )

  const toggle = useCallback(
    (key: keyof Cfg) => {
      update((prev) => applyScalar(prev, key as ScalarKey, !toCfg(prev)[key]))
    },
    [update],
  )

  const setCategories = useCallback(
    (fn: (cats: CfgCategory[]) => CfgCategory[]) => {
      update((prev) => applyCategories(prev, fn(toCfg(prev).categories)))
    },
    [update],
  )

  const toggleCat = useCallback(
    (id: string) => {
      setCategories((cats) =>
        cats.map((c) => (c.id === id && !c.locked ? { ...c, enabled: !c.enabled } : c)),
      )
    },
    [setCategories],
  )

  const deleteCat = useCallback(
    (id: string) => {
      setCategories((cats) => cats.filter((c) => !(c.id === id && !c.locked)))
    },
    [setCategories],
  )

  const applyTheme = useCallback(
    (id: string) => {
      const t = findBannerTheme(id)
      if (!t) return
      update((prev) => ({
        ...prev,
        theme: { ...prev.theme, accent: t.accent, mode: t.mode, borderRadius: t.borderRadius, fontFamily: t.fontFamily },
        banner: { ...prev.banner, layout: t.layout, position: t.position, overlay: t.overlay },
      }))
    },
    [update],
  )

  const addPreset = useCallback(
    (id: string) => {
      const preset = PRESETS[id]
      if (!preset) return
      setCategories((cats) => (cats.some((c) => c.id === id) ? cats : [...cats, preset]))
    },
    [setCategories],
  )

  const createCategory = useCallback(
    (draft: { name: string; desc: string; signals: string[]; required: boolean }) => {
      const name = draft.name.trim()
      if (!name) return
      setCategories((cats) => {
        const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "category"
        let id = base
        let n = 2
        while (cats.some((c) => c.id === id)) {
          id = `${base}-${n}`
          n++
        }
        const cat: CfgCategory = {
          id,
          name,
          desc: draft.desc.trim() || "Custom consent category.",
          signals: draft.signals.length ? draft.signals : ["functionality_storage"],
          enabled: true,
          locked: draft.required,
        }
        return [...cats, cat]
      })
    },
    [setCategories],
  )

  const setScripts = useCallback(
    (fn: (scripts: CfgScript[]) => CfgScript[]) => {
      update((prev) => applyScripts(prev, fn(toCfg(prev).scripts)))
    },
    [update],
  )

  const deleteScript = useCallback(
    (index: number) => {
      setScripts((scripts) => scripts.filter((_, i) => i !== index))
    },
    [setScripts],
  )

  const createScript = useCallback(
    (draft: { name: string; type: ScriptType; value: string; id: string; cat: string; purpose?: string }) => {
      const name = draft.name.trim()
      const value = draft.value.trim()
      // A managed script is meaningless without a payload to gate — require both
      // a name and a value (URL or inline code) so we never inject an empty tag.
      if (!name || !value) return
      setScripts((scripts) => [
        ...scripts,
        { name, type: draft.type, value, id: draft.id.trim(), cat: draft.cat, purpose: (draft.purpose ?? "").trim() },
      ])
    },
    [setScripts],
  )

  const addDetectedTrackers = useCallback(
    (trackers: DetectedTracker[]) => {
      if (!trackers.length) return
      update((prev) => applyDetectedTrackers(prev, trackers))
    },
    [update],
  )

  const addLanguage = useCallback(
    (code: string) => {
      const c = code.trim().toLowerCase()
      if (!c) return
      update((prev) => {
        if (prev.strings.translations[c]) return prev
        return { ...prev, strings: { ...prev.strings, translations: { ...prev.strings.translations, [c]: {} } } }
      })
    },
    [update],
  )

  const removeLanguage = useCallback(
    (code: string) => {
      update((prev) => {
        if (!prev.strings.translations[code]) return prev
        const translations = { ...prev.strings.translations }
        delete translations[code]
        return { ...prev, strings: { ...prev.strings, translations } }
      })
    },
    [update],
  )

  const localeValue = useCallback(
    (locale: string, key: LocalizableFieldKey): string => {
      const field = LOCALE_FIELD_MAP[key]
      const value = config.strings.translations[locale]?.[field]
      return typeof value === "string" ? value : ""
    },
    [config],
  )

  const setLocaleValue = useCallback(
    (locale: string, key: LocalizableFieldKey, value: string) => {
      const field = LOCALE_FIELD_MAP[key]
      update((prev) => {
        const current = prev.strings.translations[locale] ?? {}
        const nextLocale: Partial<LocaleStrings> = { ...current }
        // An empty override falls back to the base copy, so clear rather than store "".
        if (value.trim() === "") delete nextLocale[field]
        else nextLocale[field] = value
        return {
          ...prev,
          strings: { ...prev.strings, translations: { ...prev.strings.translations, [locale]: nextLocale } },
        }
      })
    },
    [update],
  )

  const categoryText = useCallback(
    (locale: string, id: string, field: "label" | "description"): string => {
      if (locale === "") {
        const cat = config.categories.find((c) => c.id === id)
        const cs = config.strings.categories[id]
        return (field === "label" ? cs?.label ?? cat?.label : cs?.description ?? cat?.description) ?? ""
      }
      return config.strings.translations[locale]?.categories?.[id]?.[field] ?? ""
    },
    [config],
  )

  const setCategoryText = useCallback(
    (locale: string, id: string, field: "label" | "description", value: string) => {
      if (locale === "") {
        const key = field === "label" ? "name" : "desc"
        setCategories((cats) => cats.map((c) => (c.id === id ? { ...c, [key]: value } : c)))
        return
      }
      update((prev) => {
        const current = prev.strings.translations[locale] ?? {}
        const cats = { ...current.categories }
        const entry = { label: "", description: "", ...cats[id], [field]: value.trim() === "" ? "" : value }
        // Both fields empty = no override, so drop the entry instead of storing blanks.
        if (!entry.label && !entry.description) delete cats[id]
        else cats[id] = entry
        const nextLocale: Partial<LocaleStrings> = { ...current, categories: cats }
        if (Object.keys(cats).length === 0) delete nextLocale.categories
        return {
          ...prev,
          strings: { ...prev.strings, translations: { ...prev.strings.translations, [locale]: nextLocale } },
        }
      })
    },
    [update, setCategories],
  )

  const setAbEnabled = useCallback(
    (enabled: boolean) => {
      update((prev) => applyAbTest(prev, enabled, toCfg(prev).abVariants))
    },
    [update],
  )

  const setAbVariants = useCallback(
    (fn: (variants: CfgVariant[]) => CfgVariant[]) => {
      update((prev) => {
        const cur = toCfg(prev)
        return applyAbTest(prev, cur.abTestEnabled, fn(cur.abVariants))
      })
    },
    [update],
  )

  return {
    cfg,
    canUsePro,
    previewCfg,
    status,
    error,
    set,
    toggle,
    toggleCat,
    deleteCat,
    addPreset,
    applyTheme,
    createCategory,
    deleteScript,
    createScript,
    addDetectedTrackers,
    addLanguage,
    removeLanguage,
    localeValue,
    setLocaleValue,
    categoryText,
    setCategoryText,
    setAbEnabled,
    setAbVariants,
  }
}
