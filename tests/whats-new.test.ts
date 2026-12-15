import { describe, expect, it } from "vitest"

import { UI_CATALOGS, UI_LOCALES } from "../shared-ui/src/i18n"
import { WHATS_NEW_ITEMS, WHATS_NEW_RELEASE, shouldShowWhatsNew } from "../shared-ui/src/whats-new"

describe("What's new dialog", () => {
  it("never shows on a new install (the setup guide runs instead)", () => {
    expect(shouldShowWhatsNew(null, null)).toBe(false)
  })

  it("shows once to people who onboarded before this release", () => {
    expect(shouldShowWhatsNew("1", null)).toBe(true)
    expect(shouldShowWhatsNew("1", "2026-01")).toBe(true)
  })

  it("stays hidden once this release was seen", () => {
    expect(shouldShowWhatsNew("1", WHATS_NEW_RELEASE)).toBe(false)
  })

  it("every item is translated in all 10 languages", () => {
    for (const l of UI_LOCALES) {
      for (const it of WHATS_NEW_ITEMS) {
        expect(UI_CATALOGS[l][it.title], `${l}.${it.title}`).toBeTruthy()
        expect(UI_CATALOGS[l][it.body], `${l}.${it.body}`).toBeTruthy()
      }
    }
  })
})
