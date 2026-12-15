/**
 * Shopify Billing for the Consentful Shopify app (plan P3 #3, L1).
 *
 * Apps sold on the Shopify App Store must charge through Shopify, so the
 * Shopify app never links to the Dodo checkout. The flow:
 *
 *   1. The embedded app asks App Bridge for a session token (`shopify.idToken()`)
 *      and POSTs the plan to the Worker (`/api/billing/subscribe`).
 *   2. The Worker verifies the token (HS256, signed with the app secret),
 *      exchanges it for an offline Admin API token, and creates the
 *      subscription with `appSubscriptionCreate`. The merchant approves it on
 *      Shopify's confirmation page and comes back to the app.
 *   3. On every app open (`/api/billing/sync`) and on the
 *      `app_subscriptions/update` webhook, the Worker reads the shop's
 *      subscription from Shopify and calls the portal's
 *      `/v1/account/shopify/sync` with a shared secret. The portal moves the
 *      shop's one licence onto the plan (or back to Free) and returns its key;
 *      the app activates that key for the storefront domain.
 *
 * Prices match the portal (packages/config/src/pricing.ts). Everything here is
 * pure or takes `fetchImpl`, so it is unit-tested without the network.
 */

export type ShopifyPlanSlug =
  | "solo-monthly"
  | "solo-yearly"
  | "studio-monthly"
  | "studio-yearly"
  | "agency-monthly"
  | "agency-yearly"

export interface ShopifyPlan {
  slug: ShopifyPlanSlug
  /** The subscription name Shopify shows the merchant (and we map back from). */
  name: string
  label: string
  sites: number
  amount: number
  interval: "EVERY_30_DAYS" | "ANNUAL"
}

export const SHOPIFY_PLANS: readonly ShopifyPlan[] = [
  { slug: "solo-monthly", name: "Consentful Solo (monthly)", label: "Solo", sites: 1, amount: 12, interval: "EVERY_30_DAYS" },
  { slug: "solo-yearly", name: "Consentful Solo (yearly)", label: "Solo", sites: 1, amount: 99, interval: "ANNUAL" },
  { slug: "studio-monthly", name: "Consentful Studio (monthly)", label: "Studio", sites: 5, amount: 24, interval: "EVERY_30_DAYS" },
  { slug: "studio-yearly", name: "Consentful Studio (yearly)", label: "Studio", sites: 5, amount: 199, interval: "ANNUAL" },
  { slug: "agency-monthly", name: "Consentful Agency (monthly)", label: "Agency", sites: 25, amount: 49, interval: "EVERY_30_DAYS" },
  { slug: "agency-yearly", name: "Consentful Agency (yearly)", label: "Agency", sites: 25, amount: 399, interval: "ANNUAL" },
]

export function planBySlug(slug: unknown): ShopifyPlan | null {
  return SHOPIFY_PLANS.find((p) => p.slug === slug) ?? null
}

export function planByName(name: unknown): ShopifyPlan | null {
  return SHOPIFY_PLANS.find((p) => p.name === name) ?? null
}

const SHOP_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/

export const BILLING_API_VERSION = "2026-07"

/* -------------------------------------------------------------------------- */
/* Session tokens                                                             */
/* -------------------------------------------------------------------------- */

function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToB64url(bytes: Uint8Array): string {
  let bin = ""
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

async function hmacSha256(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)))
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Sign an HS256 JWT (used by tests to mint App Bridge-style tokens). */
export async function signSessionToken(payload: Record<string, unknown>, secret: string): Promise<string> {
  const enc = (o: unknown) => bytesToB64url(new TextEncoder().encode(JSON.stringify(o)))
  const head = `${enc({ alg: "HS256", typ: "JWT" })}.${enc(payload)}`
  return `${head}.${bytesToB64url(await hmacSha256(secret, head))}`
}

/**
 * Verify an App Bridge session token and return the shop it was issued for,
 * or `null`. Checks the signature, `aud` (our client id), `exp`/`nbf` (with a
 * few seconds of clock skew) and that `dest` is a myshopify.com shop.
 */
export async function verifySessionToken(
  token: string,
  apiKey: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string | null> {
  if (!token || !apiKey || !secret) return null
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const [h, p, sig] = parts as [string, string, string]
  try {
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h))) as { alg?: string }
    if (header.alg !== "HS256") return null
    const expected = bytesToB64url(await hmacSha256(secret, `${h}.${p}`))
    if (!safeEqual(expected, sig)) return null
    const claims = JSON.parse(new TextDecoder().decode(b64urlToBytes(p))) as {
      aud?: string
      exp?: number
      nbf?: number
      dest?: string
    }
    const skew = 10
    if (claims.aud !== apiKey) return null
    if (typeof claims.exp !== "number" || claims.exp + skew < nowSec) return null
    if (typeof claims.nbf === "number" && claims.nbf - skew > nowSec) return null
    const shop = new URL(String(claims.dest)).hostname.toLowerCase()
    return SHOP_RE.test(shop) ? shop : null
  } catch {
    return null
  }
}

/* -------------------------------------------------------------------------- */
/* Admin API (server side, offline token)                                     */
/* -------------------------------------------------------------------------- */

export interface BillingEnv {
  SHOPIFY_API_KEY: string
  SHOPIFY_API_SECRET: string
  /** Portal origin, e.g. https://consentful.theplugins.co (rewrites /v1/account/*). */
  PORTAL_API_URL: string
  /** Shared with the portal API (`SHOPIFY_BRIDGE_SECRET` there too). */
  SHOPIFY_BRIDGE_SECRET: string
  /** "true" makes every charge a test charge. Development stores always get test charges. */
  SHOPIFY_BILLING_TEST?: string
}

type Fetch = typeof fetch

/** Token exchange: session token → offline Admin API access token. */
export async function exchangeToken(shop: string, idToken: string, env: BillingEnv, fetchImpl: Fetch = fetch): Promise<string> {
  const res = await fetchImpl(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_id: env.SHOPIFY_API_KEY,
      client_secret: env.SHOPIFY_API_SECRET,
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: idToken,
      subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
      requested_token_type: "urn:shopify:params:oauth:token-type:offline-access-token",
    }),
  })
  if (!res.ok) throw new Error(`Token exchange failed (${res.status})`)
  const body = (await res.json()) as { access_token?: string }
  if (!body.access_token) throw new Error("Token exchange returned no token")
  return body.access_token
}

async function adminGql<T>(shop: string, token: string, query: string, variables: Record<string, unknown>, fetchImpl: Fetch): Promise<T> {
  const res = await fetchImpl(`https://${shop}/admin/api/${BILLING_API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  })
  if (!res.ok) throw new Error(`Shopify Admin API failed (${res.status})`)
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] }
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "))
  if (!body.data) throw new Error("Shopify Admin API returned no data")
  return body.data
}

/** Where Shopify sends the merchant after approving: back into the app. */
export function returnUrl(shop: string, apiKey: string): string {
  return `https://admin.shopify.com/store/${shop.replace(/\.myshopify\.com$/, "")}/apps/${apiKey}?billing=1`
}

/** Free days before the first charge (plan §18 F6: the 14-day live trial, Shopify-billed). */
export const SHOPIFY_TRIAL_DAYS = 14

const SHOP_PLAN = `query ShopPlan { shop { plan { partnerDevelopment } } }`

/**
 * True for Partner development stores (Shopify's app reviewers use these).
 * They can only accept test charges, so billing uses `test: true` there and
 * real charges everywhere else. Any error counts as "not a dev store".
 */
export async function isDevelopmentStore(shop: string, token: string, fetchImpl: Fetch = fetch): Promise<boolean> {
  try {
    const data = await adminGql<{ shop: { plan: { partnerDevelopment: boolean } | null } }>(shop, token, SHOP_PLAN, {}, fetchImpl)
    return data.shop.plan?.partnerDevelopment === true
  } catch {
    return false
  }
}

const CREATE = `mutation Create($name: String!, $returnUrl: URL!, $test: Boolean, $trialDays: Int, $lineItems: [AppSubscriptionLineItemInput!]!) {
  appSubscriptionCreate(name: $name, returnUrl: $returnUrl, test: $test, trialDays: $trialDays, lineItems: $lineItems) {
    confirmationUrl
    userErrors { field message }
  }
}`

/** Create the subscription; returns Shopify's confirmation page URL. */
export async function createSubscription(
  shop: string,
  token: string,
  plan: ShopifyPlan,
  env: BillingEnv,
  fetchImpl: Fetch = fetch,
  devStore = false,
): Promise<string> {
  const data = await adminGql<{
    appSubscriptionCreate: { confirmationUrl: string | null; userErrors: { message: string }[] }
  }>(
    shop,
    token,
    CREATE,
    {
      name: plan.name,
      returnUrl: returnUrl(shop, env.SHOPIFY_API_KEY),
      test: devStore || env.SHOPIFY_BILLING_TEST === "true",
      // Shopify only applies trial days once per shop and app.
      trialDays: SHOPIFY_TRIAL_DAYS,
      lineItems: [
        {
          plan: {
            appRecurringPricingDetails: {
              price: { amount: plan.amount, currencyCode: "USD" },
              interval: plan.interval,
            },
          },
        },
      ],
    },
    fetchImpl,
  )
  const r = data.appSubscriptionCreate
  if (r.userErrors.length) throw new Error(r.userErrors.map((e) => e.message).join("; "))
  if (!r.confirmationUrl) throw new Error("Shopify returned no confirmation URL")
  return r.confirmationUrl
}

export interface SubscriptionState {
  status: string
  planSlug: ShopifyPlanSlug | null
  subscriptionId: string | null
  currentPeriodEnd: string | null
  test: boolean
}

const ACTIVE = `query Active {
  currentAppInstallation {
    activeSubscriptions { id name status currentPeriodEnd test }
  }
}`

/** The shop's active Consentful subscription, or status NONE. */
export async function readSubscription(shop: string, token: string, fetchImpl: Fetch = fetch): Promise<SubscriptionState> {
  const data = await adminGql<{
    currentAppInstallation: {
      activeSubscriptions: { id: string; name: string; status: string; currentPeriodEnd: string | null; test: boolean }[]
    }
  }>(shop, token, ACTIVE, {}, fetchImpl)
  const sub = data.currentAppInstallation.activeSubscriptions.find((s) => planByName(s.name))
  if (!sub) return { status: "NONE", planSlug: null, subscriptionId: null, currentPeriodEnd: null, test: false }
  return {
    status: sub.status,
    planSlug: planByName(sub.name)!.slug,
    subscriptionId: sub.id,
    currentPeriodEnd: sub.currentPeriodEnd,
    test: sub.test,
  }
}

export interface PortalSyncResult {
  licenseKey: string
  planSlug: string | null
  active: boolean
  status: string
}

/** Tell the portal; it updates the shop's licence and returns the key. */
export async function syncToPortal(
  shop: string,
  state: SubscriptionState,
  env: BillingEnv,
  fetchImpl: Fetch = fetch,
): Promise<PortalSyncResult> {
  const res = await fetchImpl(`${env.PORTAL_API_URL.replace(/\/$/, "")}/v1/account/shopify/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.SHOPIFY_BRIDGE_SECRET}` },
    body: JSON.stringify({ shop, ...state }),
  })
  if (!res.ok) throw new Error(`Portal sync failed (${res.status})`)
  return (await res.json()) as PortalSyncResult
}

/** Map an `app_subscriptions/update` webhook body to a sync state. */
export function stateFromWebhook(body: unknown): SubscriptionState | null {
  const sub = (body as { app_subscription?: Record<string, unknown> } | null)?.app_subscription
  if (!sub) return null
  const plan = planByName(sub["name"])
  if (!plan) return null
  return {
    status: String(sub["status"] ?? "").toUpperCase(),
    planSlug: plan.slug,
    subscriptionId: typeof sub["admin_graphql_api_id"] === "string" ? sub["admin_graphql_api_id"] : null,
    currentPeriodEnd: null,
    test: false,
  }
}
