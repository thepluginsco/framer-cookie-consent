import { describe, expect, it } from "vitest"

import { UI_CATALOGS, UI_LOCALES, detectUiLocale, fillNodes, matchUiLocale, translate } from "../shared-ui/src/i18n"
import { en } from "../shared-ui/src/i18n/catalog-a"

const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe("editor UI catalogs (plan §10 L2)", () => {
  it("every locale has every English key, non-empty", () => {
    for (const l of UI_LOCALES) {
      const cat = UI_CATALOGS[l]
      for (const k of Object.keys(en) as (keyof typeof en)[]) {
        expect(cat[k], `${l}.${k}`).toBeTruthy()
      }
      expect(Object.keys(cat).sort(), l).toEqual(Object.keys(en).sort())
    }
  })

  it("every translation keeps the same {slots} as English", () => {
    for (const l of UI_LOCALES) {
      for (const k of Object.keys(en) as (keyof typeof en)[]) {
        expect(slots(UI_CATALOGS[l][k] ?? ""), `${l}.${k}`).toEqual(slots(en[k]))
      }
    }
  })
})

describe("locale detection", () => {
  it("prefers the saved choice, then browser languages, then English", () => {
    expect(detectUiLocale("ja", ["de-DE"])).toBe("ja")
    expect(detectUiLocale(null, ["nl-NL", "pt-BR"])).toBe("pt")
    expect(detectUiLocale("xx", ["zh-Hant-TW"])).toBe("zh")
    expect(detectUiLocale(null, ["nl"])).toBe("en")
    expect(detectUiLocale(undefined, undefined)).toBe("en")
  })
  it("matches base tags", () => {
    expect(matchUiLocale("AR-eg")).toBe("ar")
    expect(matchUiLocale("ko_KR")).toBe("ko")
    expect(matchUiLocale("")).toBeNull()
  })
})

describe("translate / fillNodes", () => {
  it("fills vars and falls back to English", () => {
    expect(translate("de", "titleGoLive", { domain: "a.com" })).toBe("Live gehen auf a.com")
    expect(translate("en", "liveSites", { n: 5 })).toBe("5 live sites")
    expect(translate("fr", "doneTitle")).toBe("{plan} est actif")
  })
  it("places nodes in the language's order", () => {
    const parts = fillNodes(translate("ko", "codeSent", { }), { email: "<E>" })
    expect(parts[0]).toBe("<E>")
    expect(fillNodes("a {x} b {y}", { y: 1 })).toEqual(["a {x} b ", 1])
  })
})
