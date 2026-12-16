/**
 * The License panel — identical on every platform (Framer, Webflow, WordPress,
 * Shopify, Wix, universal embed).
 *
 * Licensing is a portal concern: the user pastes a license key and the editor
 * activates the site's DOMAIN against it (a seat) via {@link useLicense}; the
 * published runtime then unlocks on its own by verifying a domain-scoped token
 * at boot. Hosts that can't detect their live domain (e.g. the universal embed,
 * or a site not yet published) let the user type it.
 */

import { useEffect, useState } from "react"

import { PORTAL_API_BASE, PORTAL_DASHBOARD_URL, type LicenseTier } from "@framer-cookie-consent/shared"

import { useHost } from "../host"
import type { ConsentfulModel } from "../model"
import { T } from "../tokens"
import { Button, Card, Eyebrow, Icon, Toggle } from "../ui"
import { useLicense, type LicenseApi, type LicenseStatus } from "./use-license"
import { useAccount, type AccountApi } from "../account/account-context"
import { GoLiveNotice } from "../account/GoLiveNotice"

const STATUS_PILL: Record<LicenseStatus, { color: string; bg: string }> = {
  trial: { color: T.ink3, bg: T.sunken },
  validating: { color: "#3d5680", bg: T.accentSoft },
  active: { color: T.successText, bg: T.successSoft },
  invalid: { color: T.danger, bg: T.dangerSoft },
  offline: { color: T.warn, bg: T.warnSoft },
}

const TIER_LABEL: Record<LicenseTier, string> = {
  trial: "Free",
  lifetime: "Lifetime",
  pro: "Pro",
  agency: "Agency",
}

/** Every paid plan unlocks all of these (flat gating); plans differ only by site count. */
const PRO_FEATURES = [
  { label: "Every layout, theme & custom CSS", description: "Cards, modals, your colours — not the Consentful-branded bar." },
  { label: "Your own wording, in any language", description: "Write the banner text yourself, in 29 built-in languages or your own translations." },
  { label: "Custom categories", description: "Add your own consent categories beyond the standard four." },
  { label: "Geo-targeting", description: "Auto opt-in / opt-out by visitor region." },
  { label: "Preference center & A/B testing", description: "Per-vendor toggles and consent-rate experiments." },
  { label: "Consent analytics", description: "See accept / reject rates over time." },
] as const

function statusPillText(status: LicenseStatus, tier: LicenseTier): string {
  switch (status) {
    case "active":
      return `${TIER_LABEL[tier]} · Active`
    case "validating":
      return "Activating…"
    case "invalid":
      return "Not activated"
    case "offline":
      return "Offline · last status"
    default:
      return "Not activated"
  }
}

const inputStyle = (busy: boolean, mono: boolean) => ({
  flex: 1,
  minWidth: 0,
  height: T.control,
  boxSizing: "border-box" as const,
  padding: `0 ${T.controlPadX}px`,
  border: `1px solid ${T.border}`,
  borderRadius: T.rMd,
  background: busy ? T.sunken : T.surface,
  fontFamily: mono ? T.mono : "inherit",
  fontSize: 12,
  color: T.ink,
  outline: "none",
})

/**
 * The License tab. Pass the shell's `lic` so the tab shows the activation the
 * user just made on the activation screen (one license state, not two), and so
 * removing the key here sends the editor straight back to that screen.
 */
export function LicensePanel({ m, lic }: { m: ConsentfulModel; lic?: LicenseApi }) {
  return lic ? <LicenseBody lic={lic} /> : <OwnLicensePanel m={m} />
}

/** Fallback for hosts that render the panel outside the shell's license state. */
function OwnLicensePanel({ m }: { m: ConsentfulModel }) {
  void m
  return <LicenseBody lic={useLicense()} />
}

function LicenseBody({ lic }: { lic: LicenseApi }) {
  const licensed = lic.status === "active"
  /** Activated on a paid plan (Free keys activate too, but unlock nothing). */
  const paid = licensed && lic.tier !== "trial"
  // Hosts where the credit is the owner's opt-in (WordPress) don't promise it here.
  const host = useHost()
  // Hosts that open without a key (Framer) run Free on preview/staging only;
  // a live custom domain needs a paid seat.
  const freeOnStagingOnly = host.requireActivation === false
  const creditOptIn = host.useCreditVisible !== undefined
  const busy = lic.status === "validating"

  const [draft, setDraft] = useState(lic.key)
  useEffect(() => {
    setDraft(lic.key)
  }, [lic.key])

  const [domainDraft, setDomainDraft] = useState(lic.domain ?? "")
  useEffect(() => {
    if (lic.domain) setDomainDraft(lic.domain)
  }, [lic.domain])

  const pill = STATUS_PILL[lic.status]
  const account = useAccount()
  const activateNow = () => {
    if (!lic.domainFromHost && domainDraft.trim()) lic.setDomain(domainDraft)
    account?.track("key_activated", { how: "pasted" })
    void lic.enterKey(draft)
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <GoLiveNotice from="license_tab" />
      {account ? <AccountCard a={account} /> : null}
      {account ? <UsageDataRow a={account} /> : null}
      <Card style={{ padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 13 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.ink, letterSpacing: "-.01em" }}>License key</div>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 600, color: pill.color }}>
            <span aria-hidden style={{ width: 7, height: 7, borderRadius: "50%", background: "currentColor" }} />
            {statusPillText(lic.status, lic.tier)}
          </span>
        </div>

        {!lic.domainFromHost ? (
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: T.ink2, marginBottom: 6 }}>Site domain</div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                placeholder="example.com"
                value={domainDraft}
                disabled={busy}
                onChange={(e) => setDomainDraft(e.target.value)}
                onBlur={() => !licensed && domainDraft.trim() && lic.setDomain(domainDraft)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && licensed && domainDraft.trim()) void lic.bindDomain(domainDraft)
                }}
                style={inputStyle(busy, false)}
              />
              {licensed ? (
                <Button variant="secondary" disabled={busy || !domainDraft.trim()} onClick={() => void lic.bindDomain(domainDraft)}>
                  Save domain
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div style={{ display: "flex", gap: 8 }}>
          <input
            type="text"
            placeholder="CNSNT-XXXX-XXXX-XXXX"
            value={draft}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && draft.trim() && !busy) activateNow()
            }}
            style={inputStyle(busy, true)}
          />
          {licensed ? (
            <Button variant="secondary" onClick={() => void lic.removeKey()}>Remove</Button>
          ) : (
            <Button variant="dark" loading={busy} disabled={!draft.trim()} onClick={activateNow}>
              {busy ? "Activating…" : "Activate"}
            </Button>
          )}
        </div>

        {lic.message ? (
          <div style={{ fontSize: 11.5, color: lic.status === "invalid" ? T.danger : lic.status === "offline" ? T.warn : T.ink3, marginTop: 9, lineHeight: 1.5 }}>
            {lic.message}
          </div>
        ) : (
          <div style={{ fontSize: 11, color: T.ink4, marginTop: 9, lineHeight: 1.5 }}>
            {licensed
              ? lic.isDev
                ? `Platform address ${lic.domain ?? ""} activated: it runs the full banner and doesn't use a site. Activate again after connecting your own domain.`
                : paid
                  ? `Activated for ${lic.domain ?? "this site"} and all its subdomains. Your live site unlocks automatically — the key is never shown on the page.`
                  : freeOnStagingOnly
                    ? `This key is on the Free plan. Free runs on preview and staging addresses only, so ${lic.domain ?? "your live domain"} shows no banner (trackers stay blocked). Upgrade to go live.`
                    : `Free plan activated for ${lic.domain ?? "this site"}: your live site shows the basic banner${creditOptIn ? "" : " with the Consentful credit"}. Upgrade to unlock the full design.`
              : freeOnStagingOnly
                ? `Free needs no key: it runs on ${host.platformAddress ? `your ${host.platformAddress} address and ` : ""}staging addresses. To show the banner on your custom domain, buy a plan and paste its key here.`
                : `Your live site shows no banner until its domain is activated — get a free key at consentful.theplugins.co and paste it here.${host.platformAddress ? ` Your ${host.platformAddress} address shows the full banner once activated, without using a site.` : ""}`}
          </div>
        )}

        {licensed ? (
          <button type="button" onClick={() => void lic.refresh()} style={{ marginTop: 10, border: "none", background: "transparent", color: T.accentText, fontSize: 11.5, fontWeight: 700, cursor: "pointer", padding: 0 }}>
            Re-check now
          </button>
        ) : null}
      </Card>

      <Card style={{ padding: "6px 16px 12px" }}>
        <Eyebrow style={{ margin: "13px 0 4px" }}>{paid ? `${TIER_LABEL[lic.tier]} unlocks` : "Unlock with any paid plan"}</Eyebrow>
        {PRO_FEATURES.map((f, i) => (
          <div key={f.label} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 0", borderBottom: i < PRO_FEATURES.length - 1 ? `1px solid ${T.hairline}` : "none", opacity: paid ? 1 : 0.62 }}>
            <Icon name={paid ? "check_circle" : "lock"} size={18} color={paid ? T.accent : "#b9bec6"} style={{ marginTop: 1 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink }}>{f.label}</div>
              <div style={{ fontSize: 11, color: T.ink3, marginTop: 1, lineHeight: 1.4 }}>{f.description}</div>
            </div>
          </div>
        ))}
        <div style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 11, fontSize: 11.5, color: T.ink3 }}>
          <Icon name="devices" size={16} color={T.ink4} />
          {paid && lic.maxSites !== null
            ? `${lic.maxSites} ${lic.maxSites === 1 ? "site" : "sites"} on your plan · any platform`
            : freeOnStagingOnly
              ? "Free: preview & staging only · Solo 1 · Studio 5 · Agency 25 · Lifetime 3 — any platform"
              : "Free 1 site · Solo 1 · Studio 5 · Agency 25 · Lifetime 3 — any platform"}
        </div>
      </Card>

      {account && !paid ? (
        <Button variant="primary" icon="workspace_premium" full onClick={() => account.openUpgrade("license_tab")}>
          {account.liveDomain ? `Go live on ${account.liveDomain}` : "See plans"}
        </Button>
      ) : (
      <a
        href={paid ? `${PORTAL_DASHBOARD_URL}/licenses` : licensed || freeOnStagingOnly ? `${PORTAL_DASHBOARD_URL}/pricing` : `${PORTAL_DASHBOARD_URL}/signup`}
        target="_blank"
        rel="noopener noreferrer"
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, height: T.control, borderRadius: T.rLg, background: paid ? T.surface : "linear-gradient(150deg,#6a3cf0,#4b23d3)", color: paid ? T.ink : "#fff", border: paid ? `1px solid ${T.border}` : "none", fontSize: 13.5, fontWeight: 700, textDecoration: "none", boxShadow: paid ? "none" : `0 6px 16px ${T.accent}44` }}
      >
        <Icon name={paid ? "settings" : licensed ? "shopping_bag" : "key"} size={18} color={paid ? T.ink3 : "#fff"} />
        {paid ? "Manage your sites" : licensed ? "Upgrade to Pro" : freeOnStagingOnly ? "See plans to go live" : "Get a free key"}
      </a>
      )}
      <div style={{ fontSize: 11, color: T.ink4, lineHeight: 1.5, textAlign: "center" }}>
        Activation sends only your license key and this site's domain to Consentful's licensing service (
        {new URL(PORTAL_API_BASE).host}) when you click Activate, and again to re-check it when the editor opens.
        {account ? " Signing in sends your email." : ""}
        {account?.analyticsEnabled ? " The plugin also sends anonymous usage events (screens opened, upgrade steps) with a random install id." : ""} No site content leaves the editor.
      </div>
    </div>
  )
}

/** Signed-in account (in-plugin accounts only): email, plan, dashboard, sign in / out. */
/** Plan §9.5 (T5): let the user switch off the anonymous usage events. */
function UsageDataRow({ a }: { a: AccountApi }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "2px 4px" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: T.ink }}>Share anonymous usage data</div>
        <div style={{ fontSize: 11, color: T.ink3, marginTop: 1 }}>
          Which features get used, never your site content or visitor data.
        </div>
      </div>
      <Toggle size="sm" on={a.analyticsEnabled} onClick={() => a.setAnalyticsEnabled(!a.analyticsEnabled)} />
    </div>
  )
}

function AccountCard({ a }: { a: AccountApi }) {
  const s = a.status
  return (
    <Card style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: 12 }}>
      <Icon name="account_circle" size={22} color={a.signedIn ? T.accent : T.ink4} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {a.signedIn && s ? (
          <>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.account?.email}</div>
            <div style={{ fontSize: 11, color: T.ink3, marginTop: 1 }}>
              {s.plan.paid ? `${s.plan.name}${s.maxSites ? ` · ${s.maxSites} live ${s.maxSites === 1 ? "site" : "sites"}` : ""}` : "Free plan"}
              {" · "}
              <button type="button" onClick={a.signOut} style={{ border: "none", background: "transparent", color: T.ink3, textDecoration: "underline", cursor: "pointer", padding: 0, fontSize: 11 }}>
                Sign out
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: T.ink }}>Already a customer?</div>
            <div style={{ fontSize: 11, color: T.ink3, marginTop: 1 }}>Sign in with your email and your plan is applied here. No key to copy.</div>
          </>
        )}
      </div>
      {a.signedIn ? (
        <Button variant="secondary" icon="open_in_new" onClick={() => void a.openPortal("/licenses")}>
          Dashboard
        </Button>
      ) : (
        <Button variant="secondary" onClick={() => a.openUpgrade("license_signin", "email")}>
          Sign in
        </Button>
      )}
    </Card>
  )
}
