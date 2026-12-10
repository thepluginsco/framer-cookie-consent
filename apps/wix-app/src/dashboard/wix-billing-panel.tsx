/**
 * The License tab inside the Wix dashboard (plan L7): plans are bought through
 * Wix's own checkout (App Market rule), never an outside one. On open it asks
 * the Worker to sync the site's Wix plan with the portal and activates the
 * returned licence key; Upgrade opens Wix's upgrade page for this site.
 */

import { useCallback, useEffect, useState } from "react"

import { Button, Card, Icon, T, useLicense, type ConsentfulModel } from "@framer-cookie-consent/shared-ui"

import { WIX_PLANS, WIX_TRIAL_DAYS } from "../billing"
import type { WixDataClient } from "./data-client"
import { signedInstance } from "./wix-host"

export function makeWixBillingPanel(client: WixDataClient) {
  return function WixBillingPanel({ m }: { m: ConsentfulModel }) {
    void m
    const lic = useLicense()
    const instance = signedInstance()
    const [busy, setBusy] = useState(instance !== null)
    const [current, setCurrent] = useState<{ slug: string; cancelled: boolean; end: string | null } | null>(null)
    const [upgrade, setUpgrade] = useState<string | null>(null)
    const [note, setNote] = useState<string | null>(instance ? null : "Open Consentful from your Wix dashboard to choose a plan.")

    const sync = useCallback(async () => {
      if (!instance) return
      setBusy(true)
      try {
        const r = await client.billingSync(instance)
        if (r.upgradeUrl) setUpgrade(r.upgradeUrl)
        if (r.error) {
          setNote(r.error)
          return
        }
        setNote(null)
        setCurrent(r.active && r.planSlug ? { slug: r.planSlug, cancelled: r.status === "CANCELLED", end: r.currentPeriodEnd ?? null } : null)
        if (r.licenseKey && r.licenseKey !== lic.key) await lic.enterKey(r.licenseKey)
      } catch (err) {
        setNote(err instanceof Error ? err.message : String(err))
      } finally {
        setBusy(false)
      }
    }, [instance, lic])

    useEffect(() => {
      void sync()
      // Sync on open, and again when the site owner comes back from Wix's upgrade tab.
      const onFocus = () => void sync()
      window.addEventListener("focus", onFocus)
      return () => window.removeEventListener("focus", onFocus)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const plan = WIX_PLANS.find((p) => p.slug === current?.slug)
    const yearly = WIX_PLANS.filter((p) => p.cycle === "YEARLY")

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Card style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon name="workspace_premium" size={18} color={T.accent} />
            <span style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>
              {busy ? "Checking your plan…" : plan ? `${plan.label} plan · billed by Wix` : "Free plan"}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5 }}>
            {plan
              ? current?.cancelled && current.end
                ? `Renewal is off. Your plan stays active until ${new Date(current.end).toLocaleDateString()}.`
                : "Your banner runs on your connected domain. Change or cancel the plan through Wix."
              : `Free works on your *.wixsite.com address. To show the banner on your own domain, pick a plan. Every plan starts with a ${WIX_TRIAL_DAYS}-day free trial, billed by Wix.`}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button variant="primary" icon="rocket_launch" disabled={!upgrade || busy} onClick={() => upgrade && window.open(upgrade, "_blank", "noopener")}>
              {plan ? "Change plan" : "Upgrade"}
            </Button>
            <Button variant="secondary" disabled={!instance || busy} loading={busy} onClick={() => void sync()}>
              Refresh
            </Button>
          </div>
        </Card>

        <Card style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {yearly.map((p) => {
            const monthly = WIX_PLANS.find((x) => x.packageId === p.packageId && x.cycle === "MONTHLY")
            return (
              <div key={p.slug} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: T.ink2 }}>
                <span>
                  <strong style={{ color: T.ink }}>{p.label}</strong> · {p.sites === 1 ? "1 site" : `${p.sites} sites`}
                </span>
                <span>
                  ${p.amount}/yr{monthly ? ` or $${monthly.amount}/mo` : ""}
                </span>
              </div>
            )
          })}
        </Card>

        {lic.message ? <div style={{ fontSize: 11.5, color: T.ink2 }}>{lic.message}</div> : null}
        {note ? <div style={{ fontSize: 11.5, color: T.ink2, lineHeight: 1.5 }}>{note}</div> : null}
      </div>
    )
  }
}
