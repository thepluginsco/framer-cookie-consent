import { describe, expect, it } from "vitest"

import {
  createSubscription,
  planByName,
  readSubscription,
  returnUrl,
  signSessionToken,
  stateFromWebhook,
  syncToPortal,
  verifySessionToken,
  SHOPIFY_PLANS,
  type BillingEnv,
} from "../apps/shopify-app/src/billing"

const env: BillingEnv = {
  SHOPIFY_API_KEY: "key123",
  SHOPIFY_API_SECRET: "secret",
  PORTAL_API_URL: "https://portal.test/",
  SHOPIFY_BRIDGE_SECRET: "bridge",
  SHOPIFY_BILLING_TEST: "true",
}
const now = 1_800_000_000

function fakeFetch(data: unknown, calls: { url: string; init: RequestInit }[] = []) {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(data), { status: 200 })
  }) as unknown as typeof fetch
}

describe("shopify billing", () => {
  it("verifies a valid session token and returns the shop", async () => {
    const t = await signSessionToken({ aud: "key123", exp: now + 60, nbf: now - 5, dest: "https://acme.myshopify.com" }, "secret")
    expect(await verifySessionToken(t, "key123", "secret", now)).toBe("acme.myshopify.com")
  })

  it("rejects a wrong secret, wrong audience, expired token or foreign dest", async () => {
    const ok = { aud: "key123", exp: now + 60, dest: "https://acme.myshopify.com" }
    expect(await verifySessionToken(await signSessionToken(ok, "other"), "key123", "secret", now)).toBeNull()
    expect(await verifySessionToken(await signSessionToken({ ...ok, aud: "x" }, "secret"), "key123", "secret", now)).toBeNull()
    expect(await verifySessionToken(await signSessionToken({ ...ok, exp: now - 60 }, "secret"), "key123", "secret", now)).toBeNull()
    expect(await verifySessionToken(await signSessionToken({ ...ok, dest: "https://evil.com" }, "secret"), "key123", "secret", now)).toBeNull()
  })

  it("prices match the portal (Solo 12/99, Studio 24/199, Agency 49/399)", () => {
    expect(SHOPIFY_PLANS.map((p) => p.amount)).toEqual([12, 99, 24, 199, 49, 399])
    expect(planByName("Consentful Studio (yearly)")?.slug).toBe("studio-yearly")
  })

  it("creates a test subscription that returns into the app", async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const url = await createSubscription(
      "acme.myshopify.com",
      "tok",
      SHOPIFY_PLANS[0]!,
      env,
      fakeFetch({ data: { appSubscriptionCreate: { confirmationUrl: "https://confirm", userErrors: [] } } }, calls),
    )
    expect(url).toBe("https://confirm")
    const vars = JSON.parse(String(calls[0]!.init.body)).variables
    expect(vars.test).toBe(true)
    expect(vars.returnUrl).toBe(returnUrl("acme.myshopify.com", "key123"))
    expect(vars.lineItems[0].plan.appRecurringPricingDetails.price.amount).toBe(12)
  })

  it("reads the active subscription and maps it to a plan", async () => {
    const s = await readSubscription(
      "acme.myshopify.com",
      "tok",
      fakeFetch({
        data: {
          currentAppInstallation: {
            activeSubscriptions: [
              { id: "gid://shopify/AppSubscription/9", name: "Consentful Agency (monthly)", status: "ACTIVE", currentPeriodEnd: "2027-01-01T00:00:00Z", test: true },
            ],
          },
        },
      }),
    )
    expect(s).toMatchObject({ status: "ACTIVE", planSlug: "agency-monthly", test: true })
    const none = await readSubscription("acme.myshopify.com", "tok", fakeFetch({ data: { currentAppInstallation: { activeSubscriptions: [] } } }))
    expect(none.status).toBe("NONE")
  })

  it("syncs to the portal with the bridge secret", async () => {
    const calls: { url: string; init: RequestInit }[] = []
    await syncToPortal("acme.myshopify.com", { status: "NONE", planSlug: null, subscriptionId: null, currentPeriodEnd: null, test: false }, env, fakeFetch({ licenseKey: "K" }, calls))
    expect(calls[0]!.url).toBe("https://portal.test/v1/account/shopify/sync")
    expect((calls[0]!.init.headers as Record<string, string>)["Authorization"]).toBe("Bearer bridge")
  })

  it("maps the app_subscriptions/update webhook", () => {
    expect(stateFromWebhook({ app_subscription: { name: "Consentful Solo (monthly)", status: "cancelled", admin_graphql_api_id: "gid://x" } })).toMatchObject({
      status: "CANCELLED",
      planSlug: "solo-monthly",
    })
    expect(stateFromWebhook({ app_subscription: { name: "Other app" } })).toBeNull()
  })
})

describe("development stores get test charges", () => {
  const gql = (data: unknown) => (async () => new Response(JSON.stringify({ data }), { status: 200 })) as unknown as typeof fetch

  it("detects a Partner development store", async () => {
    const { isDevelopmentStore } = await import("../apps/shopify-app/src/billing")
    expect(await isDevelopmentStore("dev.myshopify.com", "t", gql({ shop: { plan: { partnerDevelopment: true } } }))).toBe(true)
    expect(await isDevelopmentStore("live.myshopify.com", "t", gql({ shop: { plan: { partnerDevelopment: false } } }))).toBe(false)
  })

  it("treats an API error as a real store", async () => {
    const { isDevelopmentStore } = await import("../apps/shopify-app/src/billing")
    const fail = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch
    expect(await isDevelopmentStore("x.myshopify.com", "t", fail)).toBe(false)
  })

  it("sends test: true only for dev stores (or the force flag)", async () => {
    const { createSubscription, SHOPIFY_PLANS } = await import("../apps/shopify-app/src/billing")
    const seen: boolean[] = []
    const f = (async (_u: string, init: { body: string }) => {
      seen.push(JSON.parse(init.body).variables.test)
      return new Response(JSON.stringify({ data: { appSubscriptionCreate: { confirmationUrl: "https://ok", userErrors: [] } } }), { status: 200 })
    }) as unknown as typeof fetch
    const env = { SHOPIFY_API_KEY: "k", SHOPIFY_API_SECRET: "s", PORTAL_API_URL: "https://p", SHOPIFY_BRIDGE_SECRET: "b", SHOPIFY_BILLING_TEST: "false" }
    await createSubscription("a.myshopify.com", "t", SHOPIFY_PLANS[0]!, env, f, false)
    await createSubscription("a.myshopify.com", "t", SHOPIFY_PLANS[0]!, env, f, true)
    await createSubscription("a.myshopify.com", "t", SHOPIFY_PLANS[0]!, { ...env, SHOPIFY_BILLING_TEST: "true" }, f, false)
    expect(seen).toEqual([false, true, true])
  })
})
