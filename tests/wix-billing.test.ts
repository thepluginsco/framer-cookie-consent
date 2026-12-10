import { describe, expect, it } from "vitest"

import {
  eventFromClaims,
  isBillingEvent,
  planFor,
  readBilling,
  stateFromInstance,
  syncToPortal,
  upgradeUrl,
  verifyWebhookJwt,
  WIX_PLANS,
  type WixBillingEnv,
} from "../apps/wix-app/src/billing"
import worker, { WIX_WEBHOOK_PATH, type Env } from "../apps/wix-app/src/worker"

const ID = "0f9f1e3a-1b2c-4d5e-8f90-1234567890ab"
const benv: WixBillingEnv = { WIX_APP_ID: "app-1", PORTAL_API_URL: "https://portal.test/", WIX_BRIDGE_SECRET: "bridge" }

const b64url = (bytes: Uint8Array) => {
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)))

async function rsaPair() {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey))
  let bin = ""
  for (const b of spki) bin += String.fromCharCode(b)
  const pem = `-----BEGIN PUBLIC KEY-----\n${btoa(bin).replace(/(.{64})/g, "$1\n")}\n-----END PUBLIC KEY-----`
  const sign = async (payload: Record<string, unknown>) => {
    const head = `${enc({ alg: "RS256", typ: "JWT" })}.${enc(payload)}`
    const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(head)))
    return `${head}.${b64url(sig)}`
  }
  return { pem, sign }
}

function recordFetch(responses: Record<string, unknown>, calls: { url: string; init?: RequestInit }[] = []) {
  return (async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) })
    const key = Object.keys(responses).find((k) => url.includes(k))
    return new Response(JSON.stringify(key ? responses[key] : {}), { status: key ? 200 : 404 })
  }) as unknown as typeof fetch
}

describe("wix billing: plans", () => {
  it("maps package + cycle to our six plans only", () => {
    expect(WIX_PLANS).toHaveLength(6)
    expect(planFor("Studio", "yearly")?.slug).toBe("studio-yearly")
    expect(planFor("solo", "MONTHLY")?.slug).toBe("solo-monthly")
    expect(planFor("solo", "TWO_YEARS")).toBeNull()
    expect(planFor("lifetime", "ONE_TIME")).toBeNull()
  })

  it("builds Wix's upgrade URL for the instance", () => {
    expect(upgradeUrl("app-1", ID)).toBe(`https://www.wix.com/apps/upgrade/app-1?appInstanceId=${ID}`)
  })
})

describe("wix billing: instance state", () => {
  it("free sites are NONE", () => {
    expect(stateFromInstance(ID, { instance: { isFree: true } }).status).toBe("NONE")
    expect(stateFromInstance(ID, {}).status).toBe("NONE")
  })

  it("a paid package is ACTIVE, renewal off is CANCELLED, unknown package is NONE", () => {
    const paid = stateFromInstance(ID, {
      instance: { isFree: false, billing: { packageName: "agency", billingCycle: "MONTHLY", expirationDate: "2027-02-01T00:00:00Z", autoRenewing: true } },
    })
    expect(paid).toEqual({ instanceId: ID, status: "ACTIVE", planSlug: "agency-monthly", currentPeriodEnd: "2027-02-01T00:00:00.000Z" })
    expect(stateFromInstance(ID, { instance: { isFree: false, billing: { packageName: "solo", billingCycle: "YEARLY", autoRenewing: false } } }).status).toBe("CANCELLED")
    expect(stateFromInstance(ID, { instance: { isFree: false, billing: { packageName: "mystery", billingCycle: "YEARLY" } } }).status).toBe("NONE")
  })

  it("reads the instance with the site token and syncs to the portal with the bridge secret", async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const f = recordFetch(
      {
        "/apps/v1/instance": { instance: { isFree: false, billing: { packageName: "solo", billingCycle: "YEARLY", autoRenewing: true } } },
        "/v1/account/wix/sync": { licenseKey: "CF-KEY", planSlug: "solo-yearly", active: true, status: "ACTIVE" },
      },
      calls,
    )
    const state = await readBilling(ID, "tok", f)
    expect((calls[0]!.init!.headers as Record<string, string>)["Authorization"]).toBe("tok")
    const r = await syncToPortal(state, benv, { siteUrl: "https://acme.com" }, f)
    expect(r.licenseKey).toBe("CF-KEY")
    expect(calls[1]!.url).toBe("https://portal.test/v1/account/wix/sync")
    expect((calls[1]!.init!.headers as Record<string, string>)["Authorization"]).toBe("Bearer bridge")
    expect(JSON.parse(String(calls[1]!.init!.body))).toMatchObject({ instanceId: ID, status: "ACTIVE", planSlug: "solo-yearly", siteUrl: "https://acme.com" })
  })
})

describe("wix billing: webhooks", () => {
  it("verifies RS256 webhook JWTs and rejects tampering or the wrong key", async () => {
    const a = await rsaPair()
    const b = await rsaPair()
    const jwt = await a.sign({ data: JSON.stringify({ eventType: "PaidPlanPurchased", instanceId: ID }) })
    expect(await verifyWebhookJwt(jwt, a.pem)).not.toBeNull()
    expect(await verifyWebhookJwt(jwt, b.pem)).toBeNull()
    const [h, , s] = jwt.split(".")
    expect(await verifyWebhookJwt(`${h}.${enc({ data: "{}" })}.${s}`, a.pem)).toBeNull()
    expect(await verifyWebhookJwt(jwt, "")).toBeNull()
  })

  it("reads the site and removal out of the nested payload", () => {
    expect(eventFromClaims({ data: JSON.stringify({ eventType: "PaidPlanChanged", instanceId: ID }) })).toEqual({ eventType: "PaidPlanChanged", instanceId: ID, removed: false })
    expect(eventFromClaims({ data: JSON.stringify({ eventType: "AppInstanceRemoved", instanceId: ID }) })?.removed).toBe(true)
    expect(eventFromClaims({ data: JSON.stringify({ eventType: "x", instanceId: "nope" }) })).toBeNull()
    expect(isBillingEvent("PaidPlanAutoRenewalCancelled")).toBe(true)
    expect(isBillingEvent("SitePropertiesUpdated")).toBe(false)
  })

  it("worker: an uninstall webhook drops the site to Free without calling Wix", async () => {
    const { pem, sign } = await rsaPair()
    const calls: { url: string; init?: RequestInit }[] = []
    const env = {
      WIX_APP_ID: "app-1",
      WIX_APP_SECRET: "s",
      CONFIGS: { get: async () => null, put: async () => {}, delete: async () => {} },
      PORTAL_API_URL: "https://portal.test",
      WIX_BRIDGE_SECRET: "bridge",
      WIX_WEBHOOK_PUBLIC_KEY: pem,
      fetchImpl: recordFetch({ "/v1/account/wix/sync": { licenseKey: "K", planSlug: "free", active: false, status: "REMOVED" } }, calls),
    } satisfies Env
    const jwt = await sign({ data: JSON.stringify({ eventType: "AppInstanceRemoved", instanceId: ID }) })
    const res = await worker.fetch(new Request(`https://w.test${WIX_WEBHOOK_PATH}`, { method: "POST", body: jwt }), env)
    expect(res.status).toBe(200)
    expect(calls).toHaveLength(1)
    expect(JSON.parse(String(calls[0]!.init!.body))).toMatchObject({ instanceId: ID, status: "REMOVED" })

    const bad = await worker.fetch(new Request(`https://w.test${WIX_WEBHOOK_PATH}`, { method: "POST", body: "x.y.z" }), env)
    expect(bad.status).toBe(401)
  })
})
