/**
 * The in-plugin upgrade sheet (plan §15 N5): plans → email code (guests) →
 * Dodo checkout in a new tab → "waiting for payment" → live. The paid key is
 * activated on this site automatically by the account provider; nothing to
 * copy or paste. Existing customers use the same sheet to sign in.
 */

import { Fragment, useEffect, useState, type ReactNode } from "react"

import { useHost } from "../host"
import { Backdrop, Dialog, ModalHeader } from "../modals"
import { T, focusRing } from "../tokens"
import { Button, Icon, Spinner } from "../ui"
import { AccountApiError, formatPrice, type PlansResponse, type AccountPlan } from "./account-client"
import { useAccount } from "./account-context"
import { UI_LOCALES, UI_LOCALE_NAMES, fillNodes, isRtlLocale, isUiLocale, type Translate, type UiKey } from "../i18n"

/** Production sites per plan (mirrors the portal's plan limits). */
const SITES: Record<string, number> = { solo: 1, studio: 5, agency: 25, lifetime: 3 }
const sitesFor = (slug: string) => SITES[slug.split("-")[0] ?? ""] ?? null

const TAGLINE: Record<string, UiKey> = {
  solo: "taglineSolo",
  studio: "taglineStudio",
  agency: "taglineAgency",
  lifetime: "taglineLifetime",
}

function errText(e: unknown, t: Translate): string {
  return e instanceof AccountApiError ? e.message : t("genericError")
}

/** A translated sentence with React nodes in its `{slots}`. */
function Rich({ text, nodes }: { text: string; nodes: Record<string, ReactNode> }) {
  return (
    <>
      {fillNodes(text, nodes).map((part, i) => (
        <Fragment key={i}>{part}</Fragment>
      ))}
    </>
  )
}

function Field({
  value,
  onChange,
  placeholder,
  mono,
  onEnter,
  inputMode,
  maxLength,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  mono?: boolean
  onEnter: () => void
  inputMode?: "email" | "numeric"
  maxLength?: number
}) {
  const [f, setF] = useState(false)
  return (
    <input
      autoFocus
      type={inputMode === "email" ? "email" : "text"}
      inputMode={inputMode}
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault()
          onEnter()
        }
      }}
      onFocus={() => setF(true)}
      onBlur={() => setF(false)}
      style={{
        width: "100%",
        boxSizing: "border-box",
        height: 40,
        padding: "0 12px",
        border: `1px solid ${T.border}`,
        borderRadius: T.rMd,
        fontSize: mono ? 18 : 13,
        letterSpacing: mono ? "6px" : "normal",
        fontFamily: mono ? T.mono : "inherit",
        color: T.ink,
        background: T.surface,
        outline: "none",
        ...(f ? { borderColor: T.accent, boxShadow: focusRing } : null),
      }}
    />
  )
}

function PlanRow({ plan, onPick, busy, strike, t }: { plan: AccountPlan; onPick: () => void; busy: boolean; strike?: number | null; t: Translate }) {
  const base = plan.slug.split("-")[0] ?? plan.slug
  const sites = sitesFor(plan.slug)
  const per = t(plan.type === "lifetime" ? "perOnce" : plan.interval === "year" ? "perYear" : "perMonth")
  const tagline = TAGLINE[base]
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={busy}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        width: "100%",
        textAlign: "left",
        padding: "11px 13px",
        borderRadius: T.rLg,
        border: `1px solid ${plan.highlighted ? T.accent : T.border}`,
        background: plan.highlighted ? T.accentSoft : T.surface,
        cursor: busy ? "wait" : "pointer",
        fontFamily: "inherit",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>{plan.name.replace(/\s*\((monthly|yearly)\)/i, "")}</span>
          {plan.badge ? (
            <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: ".04em", color: T.accentText, background: T.surface, border: `1px solid ${T.accentBorder}`, padding: "1px 6px", borderRadius: T.rPill }}>
              {plan.badge.toUpperCase()}
            </span>
          ) : null}
        </div>
        <div style={{ fontSize: 11, color: T.ink3, marginTop: 2 }}>
          {tagline ? t(tagline) : ""}
          {sites !== null ? ` · ${sites === 1 ? t("liveSite") : t("liveSites", { n: sites })}` : ""}
        </div>
      </div>
      <div style={{ textAlign: "right" }}>
        {strike ? <div style={{ fontSize: 10.5, color: T.ink4, textDecoration: "line-through" }}>{formatPrice(strike, plan.currency)}</div> : null}
        <span style={{ fontSize: 15, fontWeight: 800, color: T.ink }}>{formatPrice(plan.priceInCents, plan.currency)}</span>
        <span style={{ fontSize: 11, color: T.ink3 }}> {per}</span>
      </div>
      <Icon name="chevron_right" size={18} color={T.ink4} />
    </button>
  )
}

export function UpgradeSheet() {
  const a = useAccount()
  const host = useHost()
  const [plans, setPlans] = useState<PlansResponse | null>(null)
  const [yearly, setYearly] = useState(true)
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [pending, setPending] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [slow, setSlow] = useState(false)

  const open = !!a?.upgrade.open
  const stage = a?.upgrade.stage ?? "plans"

  // Fresh state each time the sheet opens; (re)load plans until they arrive.
  useEffect(() => {
    if (!open) return
    setError(null)
    setPending(null)
  }, [open])
  useEffect(() => {
    if (!open || !a || plans) return
    a.client
      .plans()
      .then((p) => {
        setPlans(p)
        setError(null)
      })
      .catch((e: unknown) => setError(errText(e, a.t)))
  }, [open, a, plans])

  useEffect(() => {
    setError(null)
    setSlow(false)
    if (stage !== "waiting") return
    const t = setTimeout(() => setSlow(true), 90_000)
    return () => clearTimeout(t)
  }, [stage])

  if (!a || !open) return null
  const { status, liveDomain, t } = a

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(errText(e, t))
    } finally {
      setBusy(false)
    }
  }

  const pick = (slug: string) =>
    run(async () => {
      if (!a.signedIn) {
        setPending(slug)
        a.setStage("email")
        return
      }
      await a.checkout(slug)
    })

  const sendCode = () =>
    run(async () => {
      if (!email.trim()) throw new AccountApiError("INVALID_EMAIL", t("enterEmail"))
      await a.startEmail(email.trim())
      setCode("")
      a.setStage("code")
    })

  const verify = () =>
    run(async () => {
      const s = await a.verifyEmail(email.trim(), code)
      if (s.plan.paid) {
        // An existing customer: the provider activates their key on this site.
        a.setStage("done")
        return
      }
      if (pending) {
        const slug = pending
        setPending(null)
        await a.checkout(slug)
        return
      }
      a.setStage("plans")
    })

  const withBrowser = () =>
    run(async () => {
      const s = await a.signInWithBrowser()
      if (!s) return
      if (s.plan.paid) {
        a.setStage("done")
        return
      }
      // A checkout tab can't open outside a click: show the plans again.
      setPending(null)
      a.setStage("plans")
    })

  const all = plans?.plans ?? []
  const shown = all.filter((p) => p.type === "lifetime" || (yearly ? p.interval === "year" : p.interval === "month"))
  const offer = plans?.offer?.active ? plans.offer : null
  const title =
    stage === "done"
      ? t("titleDone")
      : stage === "email" || stage === "code"
        ? pending
          ? t("titleSignInCheckout")
          : t("titleSignIn")
        : liveDomain
          ? t("titleGoLive", { domain: liveDomain })
          : t("titleUpgrade")
  const platform = host.platformAddress ? <code>{host.platformAddress}</code> : t("previewAddresses")

  return (
    <Backdrop z={60} onClose={a.closeUpgrade}>
      <Dialog width={440}>
        <div dir={isRtlLocale(a.locale) ? "rtl" : "ltr"} lang={a.locale} style={{ display: "contents" }}>
        <ModalHeader title={title} onClose={a.closeUpgrade} />
        <div style={{ padding: "16px 18px 18px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          {stage === "plans" ? (
            <>
              <div style={{ fontSize: 12, color: T.ink3, lineHeight: 1.55 }}>
                {liveDomain ? (
                  <Rich text={t("plansLive")} nodes={{ platform, domain: <strong style={{ color: T.ink }}>{liveDomain}</strong> }} />
                ) : (
                  t("plansGeneric")
                )}
              </div>

              {offer ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void pick(offer.planSlug)}
                  style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: T.rLg, border: "none", background: "linear-gradient(150deg,#6a3cf0,#4b23d3)", color: "#fff", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}
                >
                  <Icon name="local_fire_department" size={22} color="#fff" />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>{offer.label}</div>
                    <div style={{ fontSize: 11, opacity: 0.85, marginTop: 2 }}>
                      {t("offerSub", { left: offer.seatsLeft, total: offer.seatsTotal })}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    {plans?.regularLifetimeInCents ? <div style={{ fontSize: 10.5, opacity: 0.75, textDecoration: "line-through" }}>{formatPrice(plans.regularLifetimeInCents)}</div> : null}
                    <div style={{ fontSize: 16, fontWeight: 800 }}>{formatPrice(offer.priceInCents)}</div>
                  </div>
                </button>
              ) : null}

              <div style={{ display: "flex", gap: 6, alignSelf: "flex-start", background: T.sunken, padding: 3, borderRadius: T.rPill }}>
                {[
                  [t("yearly"), true],
                  [t("monthly"), false],
                ].map(([label, y]) => (
                  <button
                    key={String(label)}
                    type="button"
                    onClick={() => setYearly(y as boolean)}
                    style={{ border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 11.5, fontWeight: 700, padding: "5px 12px", borderRadius: T.rPill, background: yearly === y ? T.surface : "transparent", color: yearly === y ? T.ink : T.ink3, boxShadow: yearly === y ? "0 1px 2px rgba(16,24,40,.08)" : "none" }}
                  >
                    {String(label)}
                    {y ? t("twoMonthsFree") : ""}
                  </button>
                ))}
              </div>

              {!plans && !error ? (
                <div style={{ display: "flex", justifyContent: "center", padding: 18 }}>
                  <Spinner />
                </div>
              ) : null}
              {shown.map((p) => (
                <PlanRow key={p.slug} plan={p} busy={busy} t={t} onPick={() => void pick(p.slug)} />
              ))}

              <div style={{ fontSize: 11, color: T.ink4, lineHeight: 1.5 }}>
                {t("checkoutNote")}
              </div>
            </>
          ) : null}

          {stage === "email" ? (
            <>
              <div style={{ fontSize: 12, color: T.ink3, lineHeight: 1.55 }}>
                {pending ? t("emailPending") : t("emailCustomer")}
              </div>
              {a.pairing ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "center", padding: "6px 0" }}>
                  <div style={{ fontSize: 12, color: T.ink3, lineHeight: 1.55, textAlign: "center" }}>
                    {t("pairingWait")}
                  </div>
                  <div style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 20, fontWeight: 700, letterSpacing: "0.18em", color: T.ink }}>{a.pairing.code}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: T.ink4 }}>
                    <Spinner /> {t("pairingWaiting")}
                  </div>
                  <Button variant="secondary" onClick={() => a.cancelBrowserSignIn()}>
                    {t("cancel")}
                  </Button>
                </div>
              ) : (
                <>
                  <Button variant="secondary" full disabled={busy} onClick={() => void withBrowser()}>
                    {t("continueGoogle")}
                  </Button>
                  <div style={{ fontSize: 11, color: T.ink4, textAlign: "center" }}>{t("orEmail")}</div>
                  <Field value={email} onChange={setEmail} placeholder="you@company.com" inputMode="email" onEnter={() => void sendCode()} />
                  <Button variant="primary" full loading={busy} onClick={() => void sendCode()}>
                    {t("emailMeCode")}
                  </Button>
                </>
              )}
            </>
          ) : null}

          {stage === "code" ? (
            <>
              <div style={{ fontSize: 12, color: T.ink3, lineHeight: 1.55 }}>
                <Rich text={t("codeSent")} nodes={{ email: <strong style={{ color: T.ink }}>{email}</strong> }} />
              </div>
              <Field value={code} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} placeholder="000000" mono inputMode="numeric" maxLength={6} onEnter={() => void verify()} />
              <Button variant="primary" full loading={busy} disabled={code.length !== 6} onClick={() => void verify()}>
                {pending ? t("verifyCheckout") : t("verify")}
              </Button>
              <button type="button" onClick={() => a.setStage("email")} style={{ border: "none", background: "transparent", color: T.accentText, fontSize: 11.5, fontWeight: 700, cursor: "pointer", padding: 0, alignSelf: "flex-start" }}>
                {t("differentEmail")}
              </button>
            </>
          ) : null}

          {stage === "waiting" ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "14px 4px", textAlign: "center" }}>
              <Spinner size={26} />
              <div style={{ fontSize: 13.5, fontWeight: 700, color: T.ink }}>{t("waitingTitle")}</div>
              <div style={{ fontSize: 12, color: T.ink3, lineHeight: 1.55, maxWidth: 340 }}>
                {liveDomain ? t("waitingBodyDomain", { domain: liveDomain }) : t("waitingBody")}
              </div>
              {slow ? (
                <div style={{ fontSize: 11.5, color: T.warn, lineHeight: 1.5 }}>
                  {t("slowNote")}
                </div>
              ) : null}
              <div style={{ display: "flex", gap: 8 }}>
                <Button variant="secondary" onClick={() => a.setStage("plans")}>{t("backToPlans")}</Button>
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={() =>
                    void run(async () => {
                      const s = await a.refresh()
                      if (s?.plan.paid) a.setStage("done")
                      else setError(t("noPaymentYet"))
                    })
                  }
                >
                  {t("checkNow")}
                </Button>
              </div>
            </div>
          ) : null}

          {stage === "done" ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: "10px 4px", textAlign: "center" }}>
              <Icon name="verified" size={36} color={T.success} />
              <div style={{ fontSize: 14, fontWeight: 800, color: T.ink }}>{t("doneTitle", { plan: status?.plan.name ?? t("yourPlan") })}</div>
              <div style={{ fontSize: 12, color: T.ink3, lineHeight: 1.55, maxWidth: 340 }}>
                {liveDomain ? t("doneDomain", { domain: liveDomain }) : t("doneNoDomain")}
              </div>
              <Button variant="primary" onClick={a.closeUpgrade}>{t("done")}</Button>
            </div>
          ) : null}

          {error ? <div style={{ fontSize: 11.5, color: T.danger, fontWeight: 600, lineHeight: 1.5 }}>{error}</div> : null}

          {stage === "plans" ? (
            <div style={{ borderTop: `1px solid ${T.hairline}`, paddingTop: 10, fontSize: 11.5, color: T.ink3, display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
              {a.signedIn ? (
                <>{t("signedInAs", { email: status?.account?.email ?? "" })}</>
              ) : (
                <>
                  {t("alreadyCustomer")}{" "}
                  <button type="button" onClick={() => { setPending(null); a.setStage("email") }} style={{ border: "none", background: "transparent", color: T.accentText, fontWeight: 700, cursor: "pointer", padding: 0, fontSize: 11.5 }}>
                    {t("signIn")}
                  </button>{" "}
                  {t("toApply")}
                </>
              )}
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }} title={t("language")}>
                <Icon name="translate" size={15} color={T.ink4} />
                <select
                  aria-label={t("language")}
                  value={a.locale}
                  onChange={(e) => {
                    if (isUiLocale(e.target.value)) a.setLocale(e.target.value)
                  }}
                  style={{ border: "none", background: "transparent", color: T.ink3, fontSize: 11.5, fontFamily: "inherit", cursor: "pointer", padding: 0 }}
                >
                  {UI_LOCALES.map((l) => (
                    <option key={l} value={l}>
                      {UI_LOCALE_NAMES[l]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
        </div>
        </div>
      </Dialog>
    </Backdrop>
  )
}
