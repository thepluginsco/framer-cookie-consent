/**
 * Design-time tracker scanning: fetch the published page and run the shared,
 * pure {@link detectTrackers} engine over it.
 *
 * Only for editors that can read their own site: Framer, and WordPress (the
 * admin is on the same origin). Webflow, Shopify, Wix and the embed builder run
 * in a panel on another origin, where the browser blocks the read, so those
 * hosts leave `scanSite` out and the button is not shown.
 */

import { detectTrackers } from "@framer-cookie-consent/shared"

import type { ScanResult } from "./host"

/**
 * Scan the live site for known trackers. Never rejects: a success carries the
 * detected trackers (possibly none); a failure carries a message the modal can
 * show directly.
 */
export async function scanPublishedSite(getUrl: () => Promise<string | null>): Promise<ScanResult> {
  const url = await getUrl().catch(() => null)
  if (!url) {
    return {
      ok: false,
      reason: "not-published",
      url: null,
      message: "Publish your site first. Scanning reads the live page to find tracking tags.",
    }
  }

  try {
    const res = await fetch(url, { credentials: "omit", redirect: "follow" })
    if (!res.ok) {
      return { ok: false, reason: "fetch-failed", url, message: `Couldn't read the published page (HTTP ${res.status}).` }
    }
    return { ok: true, url, trackers: detectTrackers(await res.text()) }
  } catch {
    return {
      ok: false,
      reason: "fetch-failed",
      url,
      message: "Couldn't reach the published site from here. Your browser may be blocking it. You can still add tags by hand below.",
    }
  }
}
