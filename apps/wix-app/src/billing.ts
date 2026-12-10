/**
 * Wix Billing for the Consentful Wix app (plan L7, Phase 3.5), level with the
 * Shopify app's billing.ts.
 *
 * Apps sold on the Wix App Market charge through Wix: the plans (packages) are
 * set up in the app's Pricing page on dev.wix.com, Wix runs the checkout, and
 * the app learns the site's plan from the App Instance API. So the Wix app
 * never links to the Dodo checkout. The flow:
 *
 *   1. The dashboard's License tab shows the current plan and an Upgrade
 *      button that opens Wix's own upgrade page ({@link upgradeUrl}).
 *   2. On every dashboard open (`/api/billing/sync`) and on Wix's paid-plan
 *      webhooks (`/webhooks/wix`), the Worker reads the site's billing from
 *      `GET /apps/v1/instance` and calls the portal's `/v1/account/wix/sync`
 *      with a shared secret. The portal moves the site's one licence onto the
 *      plan (or back to Free) and returns its key; the dashboard activates it.
 *
 * Wix package ids (the "vendor product id" set per plan in the Pricing page)
 * must be `solo`, `studio` and `agency`, each with a monthly and a yearly
 * cycle. Prices mirror the portal (packages/config/src/pricing.ts).
 *
 * Everything here is pure or takes `fetchImpl`, so it is unit-tested offline.
 *
 * Sources (Wix):
 *   dev.wix.com/docs/build-apps/launch-your-app/pricing-and-billing
 *   dev.wix.com/docs/rest/app-management/app-instance/get-app-instance
 *   dev.wix.com/docs/build-apps/develop-your-app/api-integrations/events-and-webhooks
 */

import { WIX_API_BASE, WIX_APP_INSTANCE_PATH } from "./wix-api-client.js";

export type WixPackage = "solo" | "studio" | "agency";
export type WixPlanSlug = `${WixPackage}-${"monthly" | "yearly"}`;

export interface WixPlan {
  slug: WixPlanSlug;
  /** The Wix package id (vendor product id) this plan is sold under. */
  packageId: WixPackage;
  cycle: "MONTHLY" | "YEARLY";
  label: string;
  sites: number;
  /** USD, what the Pricing page should be set to. */
  amount: number;
}

export const WIX_PLANS: readonly WixPlan[] = [
  { slug: "solo-monthly", packageId: "solo", cycle: "MONTHLY", label: "Solo", sites: 1, amount: 12 },
  { slug: "solo-yearly", packageId: "solo", cycle: "YEARLY", label: "Solo", sites: 1, amount: 99 },
  { slug: "studio-monthly", packageId: "studio", cycle: "MONTHLY", label: "Studio", sites: 5, amount: 24 },
  { slug: "studio-yearly", packageId: "studio", cycle: "YEARLY", label: "Studio", sites: 5, amount: 199 },
  { slug: "agency-monthly", packageId: "agency", cycle: "MONTHLY", label: "Agency", sites: 25, amount: 49 },
  { slug: "agency-yearly", packageId: "agency", cycle: "YEARLY", label: "Agency", sites: 25, amount: 399 },
];

/** Free days before the first charge: set the same 14-day trial on each Wix plan. */
export const WIX_TRIAL_DAYS = 14;

/** A Wix package + billing cycle → our plan, or null (unknown package, one-time, 2-year…). */
export function planFor(packageName: unknown, billingCycle: unknown): WixPlan | null {
  const pkg = String(packageName ?? "").trim().toLowerCase();
  const cycle = String(billingCycle ?? "").trim().toUpperCase();
  return WIX_PLANS.find((p) => p.packageId === pkg && p.cycle === cycle) ?? null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Wix's own upgrade page for this site's app instance (opens in a new tab). */
export function upgradeUrl(appId: string, instanceId: string): string {
  return `https://www.wix.com/apps/upgrade/${encodeURIComponent(appId)}?appInstanceId=${encodeURIComponent(instanceId)}`;
}

/* -------------------------------------------------------------------------- */
/* Reading the site's plan                                                    */
/* -------------------------------------------------------------------------- */

export interface WixBillingState {
  instanceId: string;
  /** ACTIVE (paid plan in force), NONE (free), CANCELLED (renewal off, still paid until expiry) or REMOVED (app uninstalled). */
  status: "ACTIVE" | "NONE" | "CANCELLED" | "REMOVED";
  planSlug: WixPlanSlug | null;
  /** ISO date the paid period ends, when Wix gives one. */
  currentPeriodEnd: string | null;
}

interface InstanceResponse {
  instance?: {
    instanceId?: string;
    isFree?: boolean;
    billing?: {
      packageName?: string;
      billingCycle?: string;
      expirationDate?: string;
      autoRenewing?: boolean;
    } | null;
  };
}

/** Map a Get App Instance response to a billing state. Pure. */
export function stateFromInstance(instanceId: string, body: InstanceResponse): WixBillingState {
  const billing = body.instance?.billing ?? null;
  const plan = billing ? planFor(billing.packageName, billing.billingCycle) : null;
  if (body.instance?.isFree !== false || !billing || !plan) {
    return { instanceId, status: "NONE", planSlug: null, currentPeriodEnd: null };
  }
  const end = billing.expirationDate && !Number.isNaN(Date.parse(billing.expirationDate)) ? new Date(billing.expirationDate).toISOString() : null;
  // Renewal switched off: still paid until the period ends; the portal's
  // expiry + grace takes it back to Free after that.
  const status = billing.autoRenewing === false ? "CANCELLED" : "ACTIVE";
  return { instanceId, status, planSlug: plan.slug, currentPeriodEnd: end };
}

type Fetch = typeof fetch;

/** Read the site's billing with a site access token (see oauth.ts createAccessToken). */
export async function readBilling(instanceId: string, token: string, fetchImpl: Fetch = fetch): Promise<WixBillingState> {
  const res = await fetchImpl(`${WIX_API_BASE}${WIX_APP_INSTANCE_PATH}`, {
    method: "GET",
    headers: { Authorization: token, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Wix Get App Instance failed (${res.status})`);
  return stateFromInstance(instanceId, (await res.json()) as InstanceResponse);
}

/* -------------------------------------------------------------------------- */
/* Portal                                                                     */
/* -------------------------------------------------------------------------- */

export interface WixBillingEnv {
  WIX_APP_ID: string;
  /** Portal origin, e.g. https://consentful.theplugins.co (rewrites /v1/account/*). */
  PORTAL_API_URL: string;
  /** Shared with the portal API (`WIX_BRIDGE_SECRET` there too). */
  WIX_BRIDGE_SECRET: string;
}

export interface PortalSyncResult {
  licenseKey: string;
  planSlug: string | null;
  active: boolean;
  status: string;
}

/** Tell the portal; it updates the site's licence and returns the key. */
export async function syncToPortal(
  state: WixBillingState,
  env: WixBillingEnv,
  site: { siteUrl?: string } = {},
  fetchImpl: Fetch = fetch,
): Promise<PortalSyncResult> {
  const res = await fetchImpl(`${env.PORTAL_API_URL.replace(/\/$/, "")}/v1/account/wix/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.WIX_BRIDGE_SECRET}` },
    body: JSON.stringify({ ...state, ...(site.siteUrl ? { siteUrl: site.siteUrl } : {}) }),
  });
  if (!res.ok) throw new Error(`Portal sync failed (${res.status})`);
  return (await res.json()) as PortalSyncResult;
}

/* -------------------------------------------------------------------------- */
/* Webhooks                                                                   */
/* -------------------------------------------------------------------------- */

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** PEM (SPKI "PUBLIC KEY") → DER bytes. */
function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem.replace(/-----(BEGIN|END) PUBLIC KEY-----/g, "").replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Verify a Wix webhook body: a JWT signed RS256 with the app's webhook key
 * (the public key on the app's Webhooks page). Returns the claims or null.
 */
export async function verifyWebhookJwt(
  jwt: string,
  publicKeyPem: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<Record<string, unknown> | null> {
  if (!jwt || !publicKeyPem) return null;
  const parts = jwt.trim().split(".");
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts as [string, string, string];
  try {
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h))) as { alg?: string };
    if (header.alg !== "RS256") return null;
    const key = await crypto.subtle.importKey(
      "spki",
      pemToDer(publicKeyPem),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(sig), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64urlToBytes(p))) as Record<string, unknown>;
    if (typeof claims["exp"] === "number" && claims["exp"] + 60 < nowSec) return null;
    return claims;
  } catch {
    return null;
  }
}

export interface WixWebhookEvent {
  eventType: string;
  instanceId: string;
  /** The app was uninstalled: no token can be minted, the licence goes to Free. */
  removed: boolean;
}

/**
 * Read the event out of verified webhook claims. Wix nests JSON strings:
 * claims.data = '{"eventType":…,"instanceId":…,"data":"…"}'. We only need the
 * site and whether the app was removed; the plan itself is always re-read from
 * the App Instance API, so a replayed or reordered event can't set a stale plan.
 */
export function eventFromClaims(claims: Record<string, unknown>): WixWebhookEvent | null {
  try {
    const raw = claims["data"];
    const outer = (typeof raw === "string" ? JSON.parse(raw) : raw) as Record<string, unknown> | null;
    if (!outer) return null;
    const eventType = String(outer["eventType"] ?? "");
    const instanceId = String(outer["instanceId"] ?? "");
    if (!UUID_RE.test(instanceId)) return null;
    return { eventType, instanceId, removed: /removed|uninstall/i.test(eventType) };
  } catch {
    return null;
  }
}

/** Webhook event types that can change the plan (others are acknowledged and ignored). */
export function isBillingEvent(eventType: string): boolean {
  return /paid.?plan|plan.?(converted|reactivated|transferred|purchased|changed|cancel)|removed|uninstall/i.test(eventType);
}
