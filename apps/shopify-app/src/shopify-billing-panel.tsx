/**
 * The License tab inside Shopify admin (plan P3 #3): plans are bought through
 * Shopify Billing, never an outside checkout (App Store rule). On open it asks
 * the Worker to sync the shop's Shopify subscription with the portal and
 * activates the returned licence key for the storefront domain.
 */

import { useCallback, useEffect, useState } from "react"

import { Button, Card, Icon, Segmented, T, useLicense, type ConsentfulModel } from "@framer-cookie-consent/shared-ui"

import { SHOPIFY_PLANS, type ShopifyPlan } from "./billing"
import { inShopifyAdmin } from "./shopify-admin"

type Interval = "monthly" | "yearly"

interface SyncResult {
  licenseKey?: string
  planSlug?: string | null
  active?: boolean
  error?: string
}

async function sessionToken(): Promise<string> {
  const sh = (window as unknown as { shopify?: { idToken?: () => Promise<string> } }).shopify
  if (!sh?.idToken) throw new Error("Open Consentful from your Shopify admin.")
  return sh.idToken()
}

async function callBilling<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await sessionToken()}` },
    body: JSON.stringify(body ?? {}),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data.error ?? `Billing request failed (${res.status})`)
  return data
}

export function ShopifyBillingPanel({ m }: { m: ConsentfulModel }) {
  void m
  const lic = useLicense()
  const embedded = inShopifyAdmin()
  const [interval, setInterval] = useState<Interval>("yearly")
  const [current, setCurrent] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(embedded ? "sync" : null)
  const [note, setNote] = useState<string | null>(embedded ? null : "Open Consentful from your Shopify admin to choose a plan.")

  const sync = useCallback(async () => {
    setBusy("sync")
    try {
      const r = await callBilling<SyncResult>("/api/billing/sync")
      setCurrent(r.active ? (r.planSlug ?? null) : null)
      if (r.licenseKey && r.licenseKey !== lic.key) await lic.enterKey(r.licenseKey)
    } catch (err) {
      setNote(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }, [lic])

  useEffect(() => {
    if (embedded) void sync()
    // Sync once on open (and again after returning from Shopify's approval page).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded])

  const subscribe = useCallback(async (plan: ShopifyPlan) => {
    setBusy(plan.slug)
    setNote(null)
    try {
      const { confirmationUrl } = await callBilling<{ confirmationUrl: string }>("/api/billing/subscribe", { plan: plan.slug })
      // Shopify's approval page must open at the top level, not inside the admin iframe.
      window.open(confirmationUrl, "_top")
    } catch (err) {
      setNote(err instanceof Error ? err.message : String(err))
      setBusy(null)
    }
  }, [])

  const plans = SHOPIFY_PLANS.filter((p) => p.slug.endsWith(interval))
  const currentPlan = SHOPIFY_PLANS.find((p) => p.slug === current)

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Card style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Icon name="workspace_premium" size={18} color={T.accent} />
          <span style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>
            {busy === "sync" ? "Checking your plan…" : currentPlan ? `${currentPlan.label} plan · billed by Shopify` : "Free plan"}
          </span>
        </div>
        <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5 }}>
          {currentPlan
            ? `Your banner runs on your live storefront domain. Change or cancel the plan here; Shopify adds it to your store bill.`
            : `Free works on your *.myshopify.com address. To show the banner on your live domain, pick a plan; Shopify adds it to your store bill.`}
        </div>
      </Card>

      <Segmented<Interval>
        value={interval}
        options={[
          { value: "monthly", label: "Monthly" },
          { value: "yearly", label: "Yearly · 3 months free" },
        ]}
        onChange={setInterval}
      />

      {plans.map((p) => (
        <Card key={p.slug} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>{p.label}</div>
            <div style={{ fontSize: 11.5, color: T.ink3 }}>
              {p.sites === 1 ? "1 site" : `${p.sites} sites`} · ${p.amount}/{p.interval === "ANNUAL" ? "year" : "month"}
            </div>
          </div>
          <Button
            variant={p.slug === current ? "secondary" : "primary"}
            disabled={!embedded || busy !== null || p.slug === current}
            loading={busy === p.slug}
            onClick={() => void subscribe(p)}
          >
            {p.slug === current ? "Current plan" : current ? "Switch" : "Choose"}
          </Button>
        </Card>
      ))}

      {lic.message ? <div style={{ fontSize: 11.5, color: T.ink2 }}>{lic.message}</div> : null}
      {note ? <div style={{ fontSize: 11.5, color: T.ink2, lineHeight: 1.5 }}>{note}</div> : null}
    </div>
  )
}
