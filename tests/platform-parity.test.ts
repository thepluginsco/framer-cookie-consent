/**
 * Every store build is the same shared editor, so a host file is the only place
 * a platform can quietly lose a feature. These checks pin the two that did.
 */
import { readFileSync } from "node:fs"
import { afterEach, describe, expect, it, vi } from "vitest"

import { scanPublishedSite } from "../shared-ui/src/scan-site"

const HOSTS = {
  Framer: "plugin/src/host/framerHost.tsx",
  Webflow: "apps/webflow-app/src/designer/webflow-app.tsx",
  WordPress: "apps/wordpress-plugin/src/wordpress-host.tsx",
  Shopify: "apps/shopify-app/src/shopify-host.tsx",
  Wix: "apps/wix-app/src/dashboard/wix-app.tsx",
}

describe("platform parity", () => {
  for (const [name, file] of Object.entries(HOSTS)) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
    it(`${name} opens without a key`, () => expect(src).toContain("requireActivation: false"))
    it(`${name} has no scan button that can't scan`, () => expect(src).not.toContain('reason: "unsupported"'))
  }
})

describe("scanPublishedSite", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("finds trackers on the live page", async () => {
    vi.stubGlobal("fetch", async () => new Response('<script async src="https://www.googletagmanager.com/gtag/js?id=G-4XZ8QP2L7M"></script>'))
    const r = await scanPublishedSite(async () => "https://example.com/")
    expect(r.ok && r.trackers.map((t) => t.id)).toContain("ga4")
  })

  it("reports an unpublished site, an HTTP error and a blocked read", async () => {
    expect(await scanPublishedSite(async () => null)).toMatchObject({ ok: false, reason: "not-published" })
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }))
    expect(await scanPublishedSite(async () => "https://example.com/")).toMatchObject({ ok: false, reason: "fetch-failed" })
    vi.stubGlobal("fetch", async () => { throw new TypeError("blocked") })
    expect(await scanPublishedSite(async () => "https://example.com/")).toMatchObject({ ok: false, reason: "fetch-failed" })
  })
})
