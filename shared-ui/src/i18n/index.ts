/**
 * Editor UI language for the account surfaces (paywall, sign-in, go-live
 * prompt): plan §10 L2/L3. Same 10 languages as the portal and the emails.
 *
 * The locale is the saved choice if there is one, else the browser language,
 * else English. Missing keys fall back to English, so a new string never shows
 * up blank in another language.
 */
import { en, es, de, fr, pt, type UiCatalog, type UiKey } from "./catalog-a"
import { ru, zh, ja, ko, ar } from "./catalog-b"

export type { UiKey, UiCatalog }

export const UI_LOCALES = ["en", "es", "de", "fr", "pt", "ru", "zh", "ja", "ko", "ar"] as const
export type UiLocale = (typeof UI_LOCALES)[number]

/** Native names for the language switcher. */
export const UI_LOCALE_NAMES: Record<UiLocale, string> = {
  en: "English",
  es: "Español",
  de: "Deutsch",
  fr: "Français",
  pt: "Português",
  ru: "Русский",
  zh: "中文",
  ja: "日本語",
  ko: "한국어",
  ar: "العربية",
}

export const UI_CATALOGS: Record<UiLocale, Partial<UiCatalog>> = { en, es, de, fr, pt, ru, zh, ja, ko, ar }

export const UI_LOCALE_KEY = "consentful:ui-locale"

export function isUiLocale(v: unknown): v is UiLocale {
  return typeof v === "string" && (UI_LOCALES as readonly string[]).includes(v)
}

/** "pt-BR" → "pt", "zh-Hant-TW" → "zh", unknown → null. */
export function matchUiLocale(tag: string | null | undefined): UiLocale | null {
  if (!tag) return null
  const base = tag.toLowerCase().split(/[-_]/)[0]
  return isUiLocale(base) ? base : null
}

/** Saved choice first, then each browser language in order, then English. */
export function detectUiLocale(saved: string | null | undefined, browser: readonly string[] | undefined): UiLocale {
  if (isUiLocale(saved)) return saved
  for (const tag of browser ?? []) {
    const m = matchUiLocale(tag)
    if (m) return m
  }
  return "en"
}

export function isRtlLocale(locale: UiLocale): boolean {
  return locale === "ar"
}

export type UiVars = Record<string, string | number>

/** Look up `key` in `locale` (English fallback) and fill `{name}` slots. */
export function translate(locale: UiLocale, key: UiKey, vars?: UiVars): string {
  const text = UI_CATALOGS[locale]?.[key] ?? en[key]
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m))
}

export type Translate = (key: UiKey, vars?: UiVars) => string

export function browserLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return []
  return navigator.languages?.length ? navigator.languages : navigator.language ? [navigator.language] : []
}

/**
 * Split a translated string at one `{slot}` so a React node (a <code>, a link)
 * can sit where the slot is, in whatever position the language puts it.
 */
export function splitAtSlot(text: string, slot: string): [string, string] | null {
  const mark = `{${slot}}`
  const i = text.indexOf(mark)
  return i < 0 ? null : [text.slice(0, i), text.slice(i + mark.length)]
}

/**
 * Fill `{slot}` marks with nodes (strings or React elements) and return the
 * pieces in the language's own order. Slots without a node stay as text.
 */
export function fillNodes<N>(text: string, nodes: Record<string, N>): (string | N)[] {
  const out: (string | N)[] = []
  let last = 0
  for (const m of text.matchAll(/\{(\w+)\}/g)) {
    const name = m[1] ?? ""
    if (!(name in nodes)) continue
    if (m.index! > last) out.push(text.slice(last, m.index))
    out.push(nodes[name] as N)
    last = m.index! + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}
