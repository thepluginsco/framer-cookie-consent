/**
 * The eight Consentful tab panels (the main column). Each reads and mutates
 * configuration through the {@link ConsentfulModel}. Framer-native refined:
 * tokens from {@link T}, brand-blue chrome, category colour kept semantic.
 */

import { useEffect, useState } from "react"
import type { CSSProperties } from "react"

import { PORTAL_API_BASE, parse, WORDPRESS_PRO_URL, isPlaceholderLink, isPublicHttpsUrl, isSafeLink, upgradeLink, packCategory, packText, buildEmbedSnippet, generateCookiePolicy, generatePrivacyPolicy, auditAccessibility, generateAccessibilityReport, buildAccessibilityBadge, BANNER_THEMES, type BannerTheme, type EmbedForm, type A11yStatus, type ShowRegion } from "@framer-cookie-consent/shared"
import { useHost, useOptionalHost } from "./host"
import { useAccount } from "./account/account-context"
import { GoLiveNotice } from "./account/GoLiveNotice"
import { useSettingsContext } from "./settings-context"
import { T, focusRing } from "./tokens"
import { Button, Card, Eyebrow, Icon, Segmented, Stepper, Toggle, HoverButton, Spinner } from "./ui"
import {
  catColor,
  catIcon,
  CAT_NAME,
  scriptHost,
  languageName,
  COMMON_LANGUAGES,
  LOCALE_FIELD_MAP,
  type CfgVariant,
  type ConsentfulModel,
  type LocalizableFieldKey,
} from "./model"

/** Build flag (see shared-ui/src/env.d.ts): true in the Framer build. */
declare const __CF_NO_CUSTOM_ENDPOINTS__: boolean | undefined
/** `true` in the free WordPress.org build (see shell.tsx). */
declare const __CC_FREE_CORE__: boolean | undefined
/** `true` in the WordPress builds, which must not save pasted code (see env.d.ts). */
declare const __CC_NO_CUSTOM_CODE__: boolean | undefined

/* -------------------------------------------------------------------------- */
/* Shared field primitives                                                    */
/* -------------------------------------------------------------------------- */

const INPUT_BASE: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "9px 12px",
  border: `1px solid ${T.border}`,
  borderRadius: T.rMd,
  fontSize: 13,
  color: T.ink,
  background: T.surface,
  outline: "none",
  transition: "border-color .15s, box-shadow .15s",
  lineHeight: 1.5,
  fontFamily: T.sans,
}

const MONO: CSSProperties = { fontFamily: T.mono, fontSize: 12 }

/**
 * Dropdowns: a fixed height with no vertical padding and a drawn chevron, so the
 * selected text is never clipped (WebKit ignores padding/line-height on a native
 * <select>, which cut the text off inside the Framer editor).
 */
const SELECT_BASE: CSSProperties = {
  ...INPUT_BASE,
  height: 38,
  padding: "0 34px 0 12px",
  lineHeight: "normal",
  appearance: "none",
  WebkitAppearance: "none",
  cursor: "pointer",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  backgroundImage:
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "right 12px center",
}

function TextInput({
  value,
  onChange,
  placeholder,
  mono,
  multiline,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  mono?: boolean
  multiline?: boolean
}) {
  const [focused, setFocused] = useState(false)
  const style: CSSProperties = {
    ...INPUT_BASE,
    ...(multiline ? { minHeight: 80, padding: "9px 12px" } : { height: T.control, padding: `0 ${T.controlPadX}px` }),
    ...(mono ? MONO : null),
    ...(focused ? { borderColor: T.accent, boxShadow: focusRing } : null),
  }
  const common = {
    value,
    placeholder,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
    style,
  }
  return multiline ? <textarea rows={3} {...common} /> : <input type="text" {...common} />
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label style={{ fontSize: 12, fontWeight: 700, color: T.ink2, marginBottom: 6, display: "block" }}>{children}</label>
  )
}

/** A row: title + description on the left, control on the right. */
function Row({
  title,
  desc,
  children,
  border = true,
}: {
  title: string
  desc: string
  children: React.ReactNode
  border?: boolean
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "13px 0",
        borderBottom: border ? `1px solid ${T.hairline}` : "none",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>{title}</div>
        <div style={{ fontSize: 11.5, color: T.ink3, marginTop: 2, lineHeight: 1.45 }}>{desc}</div>
      </div>
      {children}
    </div>
  )
}

function DashedAdd({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <HoverButton
      onClick={onClick}
      base={{
        marginTop: 2,
        height: T.control,
        padding: "0 14px",
        border: `1.5px dashed ${T.border2}`,
        borderRadius: T.rXl,
        background: T.surface,
        color: T.ink2,
        fontSize: 12.5,
        fontWeight: 700,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 7,
        width: "100%",
        transition: "border-color .15s, color .15s, background .15s",
      }}
      hover={{ borderColor: T.accent, color: T.accentText, background: T.accentSoft }}
    >
      <Icon name="add" size={18} />
      {label}
    </HoverButton>
  )
}

function EmptyState({
  icon,
  title,
  desc,
  children,
}: {
  icon: string
  title: string
  desc: string
  children?: React.ReactNode
}) {
  return (
    <div
      style={{
        border: `1.5px dashed ${T.border2}`,
        borderRadius: T.rXl,
        padding: "30px 20px",
        textAlign: "center",
        background: T.surface,
      }}
    >
      <div
        style={{
          width: 46,
          height: 46,
          margin: "0 auto 13px",
          borderRadius: T.rLg,
          background: T.sunken,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={icon} size={24} color={T.ink4} />
      </div>
      <div style={{ fontSize: 14, fontWeight: 700, color: T.ink }}>{title}</div>
      <div style={{ fontSize: 12, color: T.ink3, marginTop: 5, lineHeight: 1.5, maxWidth: 340, margin: "5px auto 0" }}>{desc}</div>
      {children}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Categories                                                                 */
/* -------------------------------------------------------------------------- */

export function CategoriesPanel({ m, onAddCategory }: { m: ConsentfulModel; onAddCategory: () => void }) {
  const { cfg } = m
  const optionalCount = cfg.categories.filter((c) => !c.locked).length
  const presetChips = (["analytics", "marketing", "preferences"] as const)
    .filter((id) => !cfg.categories.some((c) => c.id === id))
    .map((id) => ({ id, label: CAT_NAME[id]!, icon: catIcon(id) }))

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {cfg.categories.map((c) => {
        const col = catColor(c.id)
        return (
          <div key={c.id} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rXl, padding: 15, boxShadow: T.shSm }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 13 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  flex: "0 0 auto",
                  borderRadius: T.rMd,
                  background: T.sunken,
                  border: `1px solid ${T.hairline}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={catIcon(c.id)} size={20} color={col} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: T.ink, letterSpacing: "-.01em" }}>{c.name}</span>
                  {c.locked ? (
                    <span style={{ fontSize: 11, fontWeight: 600, color: T.ink4 }}>Always on</span>
                  ) : null}
                </div>
                <div style={{ fontSize: 12, color: T.ink3, marginTop: 3, lineHeight: 1.45 }}>{c.desc}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 10 }}>
                  {c.signals.map((sig) => (
                    <span
                      key={sig}
                      style={{
                        fontFamily: T.mono,
                        fontSize: 10,
                        color: T.ink3,
                        background: T.sunken,
                        padding: "3px 7px",
                        borderRadius: T.rChip,
                        fontWeight: 500,
                      }}
                    >
                      {sig}
                    </span>
                  ))}
                </div>
              </div>
              <div style={{ flex: "0 0 auto", paddingTop: 3 }}>
                {c.locked ? (
                  <Icon name="lock" size={19} color="#c2c6ce" />
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {cfg.consentModel === "opt-in" ? (
                      <span title="Opt-in: off until the visitor switches it on" style={{ fontSize: 11, color: T.ink3, fontWeight: 600 }}>
                        Off by default
                      </span>
                    ) : (
                      <Toggle on={c.enabled} onClick={() => m.toggleCat(c.id)} />
                    )}
                    <HoverButton
                      ariaLabel={`Delete ${c.name}`}
                      onClick={() => m.deleteCat(c.id)}
                      base={{
                        width: 26,
                        height: 26,
                        border: "none",
                        background: "transparent",
                        borderRadius: T.rChip,
                        cursor: "pointer",
                        color: "#c2c6ce",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                      hover={{ background: T.dangerSoft, color: T.danger }}
                    >
                      <Icon name="close" size={17} />
                    </HoverButton>
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      })}

      {optionalCount === 0 ? (
        <EmptyState
          icon="category"
          title="No optional categories yet"
          desc="Give visitors granular choice over their data. Start from a preset:"
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 16 }}>
            {presetChips.map((p) => (
              <HoverButton
                key={p.id}
                onClick={() => m.addPreset(p.id)}
                base={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 13px",
                  border: `1px solid ${T.border}`,
                  borderRadius: T.rPill,
                  background: T.surface,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 700,
                  color: T.ink2,
                  boxShadow: T.shSm,
                }}
                hover={{ borderColor: T.accent, color: T.accentText, background: T.accentSoft }}
              >
                <Icon name={p.icon} size={17} color={catColor(p.id)} />
                {p.label}
              </HoverButton>
            ))}
          </div>
          {m.canUsePro ? (
            <button
              type="button"
              onClick={onAddCategory}
              style={{ marginTop: 15, border: "none", background: "transparent", color: T.accentText, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
            >
              or create a custom category
            </button>
          ) : null}
        </EmptyState>
      ) : (
        <ProLock locked={!m.canUsePro} note="Adding your own categories is part of paid plans. The free plan uses the standard categories.">
          <DashedAdd label="Add category" onClick={onAddCategory} />
        </ProLock>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Behavior                                                                    */
/* -------------------------------------------------------------------------- */

const SHOW_WHEN_HINT: Record<string, string> = {
  all: "The banner appears for every visitor, worldwide.",
  eea: "Only visitors detected in the EU / EEA see the banner. Visitors elsewhere aren't prompted; the consent model below decides what runs for them.",
  geo: "Only visitors in the regions you pick below see the banner. If a visitor's region can't be detected, the banner still shows.",
}

/** `by-region` targets, in picker order (see `ShowRegion`). */
const REGION_OPTIONS: Array<{ code: ShowRegion; label: string; needsGeo?: boolean }> = [
  { code: "EU", label: "EU / EEA" },
  { code: "UK", label: "United Kingdom" },
  { code: "CH", label: "Switzerland" },
  { code: "US-CA", label: "California" },
  { code: "US", label: "Rest of US" },
  { code: "CA", label: "Canada", needsGeo: true },
  { code: "BR", label: "Brazil", needsGeo: true },
  { code: "AU", label: "Australia", needsGeo: true },
  { code: "IN", label: "India", needsGeo: true },
  { code: "OTHER", label: "Rest of world" },
]

/** Region chips for the `by-region` show rule (Pro). */
function RegionPicker({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  const isPro = m.canUsePro
  const selected = new Set(cfg.showRegions)
  const toggle = (code: ShowRegion) => {
    const next = new Set(selected)
    if (next.has(code)) next.delete(code)
    else next.add(code)
    m.set("showRegions", REGION_OPTIONS.map((o) => o.code).filter((c) => next.has(c)))
  }
  const picksCountry = REGION_OPTIONS.some((o) => o.needsGeo && selected.has(o.code))
  return (
    <div style={{ marginTop: 13, paddingTop: 13, borderTop: `1px solid ${T.hairline}` }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 9 }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: T.ink2 }}>Show the banner in</span>
        {isPro ? null : <ProChip />}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, opacity: isPro ? 1 : 0.55 }}>
        {REGION_OPTIONS.map((o) => {
          const on = selected.has(o.code)
          return (
            <button
              key={o.code}
              type="button"
              disabled={!isPro}
              aria-pressed={on}
              onClick={() => toggle(o.code)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                height: 28,
                padding: "0 10px",
                borderRadius: T.rPill,
                border: `1px solid ${on ? T.accentBorder : T.border}`,
                background: on ? T.accentSoft : T.surface,
                color: on ? T.accentText : T.ink2,
                fontSize: 11.5,
                fontWeight: 700,
                fontFamily: "inherit",
                cursor: isPro ? "pointer" : "not-allowed",
              }}
            >
              {on ? <Icon name="check" size={14} color={T.accentText} /> : null}
              {o.label}
            </button>
          )
        })}
      </div>
      <div style={{ fontSize: 11, color: selected.size === 0 ? T.warn : T.ink4, lineHeight: 1.5, marginTop: 9 }}>
        {!isPro
          ? "Choosing regions is a Pro feature — Free sites show the banner in the EU/EEA, UK, Switzerland and California."
          : selected.size === 0
            ? "No regions selected — the banner will only show when a visitor's region can't be detected."
            : (typeof __CF_NO_CUSTOM_ENDPOINTS__ !== "undefined" && __CF_NO_CUSTOM_ENDPOINTS__)
              ? picksCountry
                ? "Detection uses the visitor's time zone, so Canada, Brazil, Australia and India are detected as “Rest of world”."
                : "Detection uses the visitor's time zone."
              : picksCountry && !cfg.geoEndpoint
                ? "Canada, Brazil, Australia and India need the accurate geo endpoint (below) — without it they're detected as “Rest of world”."
                : "Detection uses the visitor's time zone, or the accurate geo endpoint below when set."}
      </div>
    </div>
  )
}

const CONSENT_MODEL_HINT: Record<string, string> = {
  "opt-in":
    "GDPR-style: nothing non-essential runs until the visitor accepts. The safest, strictest default.",
  "opt-out":
    "CCPA-style: your default categories run immediately (implied consent); visitors can opt out via the reopen button.",
  auto: "Region-aware: opt-in for EU / EEA / UK / Switzerland / California (or when the region is unclear), opt-out everywhere else — one banner, correct on both sides of the Atlantic.",
}

export function BehaviorPanel({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  const isPro = m.canUsePro
  const toggles = [
    { key: "respectDNT" as const, label: 'Respect "Do Not Track"', desc: "Skip the banner and deny all when the browser signals DNT." },
    { key: "respectGPC" as const, label: "Honor Global Privacy Control", desc: "Auto-apply an opt-out of ad/marketing (not a full reject) when the browser sends GPC. Recognized under CCPA/CPRA." },
    { key: "hideAfter" as const, label: "Hide after a choice", desc: "Remove the banner once the visitor has decided." },
    { key: "reloadOnChange" as const, label: "Reload on change", desc: "Refresh the page when consent changes so tags re-evaluate." },
  ]
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Card>
        <Eyebrow style={{ marginBottom: 11 }}>When to show</Eyebrow>
        <Segmented
          value={cfg.showWhen}
          onChange={(v) => m.set("showWhen", v)}
          options={[
            { value: "all", label: "Everywhere" },
            { value: "eea", label: "EU / EEA" },
            // Choosing your own regions is geo-targeting — paid plans only.
            { value: "geo" as const, label: "By region", locked: !isPro },
          ]}
        />
        <div style={{ fontSize: 11.5, color: T.ink3, marginTop: 11, lineHeight: 1.5 }}>{SHOW_WHEN_HINT[cfg.showWhen]}</div>
        {cfg.showWhen === "geo" ? <RegionPicker m={m} /> : null}
      </Card>

      <Card>
        <Eyebrow style={{ marginBottom: 11 }}>Consent model</Eyebrow>
        <Segmented
          value={cfg.consentModel}
          onChange={(v) => m.set("consentModel", v)}
          options={[
            { value: "opt-in", label: "Opt-in" },
            { value: "opt-out", label: "Opt-out" },
            // Auto switches the model by visitor region — paid plans only.
            { value: "auto" as const, label: "Auto", locked: !isPro },
          ]}
        />
        <div style={{ fontSize: 11.5, color: T.ink3, marginTop: 11, lineHeight: 1.5 }}>{CONSENT_MODEL_HINT[cfg.consentModel]}</div>
        {isPro ? null : (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 11.5, color: T.ink3, lineHeight: 1.45 }}>
            <ProChip />
            <span>Switching automatically by visitor region (Auto, By region) is part of paid plans.</span>
          </div>
        )}
      </Card>

      {(typeof __CF_NO_CUSTOM_ENDPOINTS__ !== "undefined" && __CF_NO_CUSTOM_ENDPOINTS__) ? null : <GeoEndpointCard m={m} />}

      {(typeof __CF_NO_CUSTOM_ENDPOINTS__ !== "undefined" && __CF_NO_CUSTOM_ENDPOINTS__) ? null : <ConsentLogCard m={m} />}

      <AbTestCard m={m} />

      <Card>
        <Eyebrow style={{ marginBottom: 12 }}>Consent lifetime</Eyebrow>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>Remember a choice for</div>
            <div style={{ fontSize: 11.5, color: T.ink3, marginTop: 2, lineHeight: 1.4 }}>After this, the banner is shown again.</div>
          </div>
          <Stepper
            value={`${cfg.expiryDays} days`}
            onDec={() => m.set("expiryDays", Math.max(30, cfg.expiryDays - 30))}
            onInc={() => m.set("expiryDays", Math.min(730, cfg.expiryDays + 30))}
          />
        </div>
      </Card>

      <Card style={{ padding: "6px 16px 8px" }}>
        <Eyebrow style={{ margin: "13px 0 2px" }}>Privacy signals</Eyebrow>
        {toggles.map((t, i) => (
          <Row key={t.key} title={t.label} desc={t.desc} border={i < toggles.length - 1}>
            <Toggle on={cfg[t.key]} onClick={() => m.toggle(t.key)} />
          </Row>
        ))}
        {cfg.respectGPC ? (
          <Row
            title="Show “opt-out honored” badge"
            desc="Briefly confirm to the visitor that their GPC signal was respected."
            border={false}
          >
            <Toggle on={cfg.gpcBadge} onClick={() => m.toggle("gpcBadge")} />
          </Row>
        ) : null}
      </Card>

      <ProLock locked={!isPro} note="The floating reopen button is part of paid plans.">
      <Card style={{ padding: "6px 16px 14px" }}>
        <Eyebrow style={{ margin: "13px 0 2px" }}>Reopen button</Eyebrow>
        <Row
          title="Floating preferences button"
          desc="Show a small round button with the Consentful mark so visitors can reopen preferences and withdraw consent at any time — recommended for GDPR."
          border={cfg.floatingButton}
        >
          <Toggle on={cfg.floatingButton} onClick={() => m.toggle("floatingButton")} />
        </Row>
        {cfg.floatingButton ? (
          <div style={{ paddingTop: 12 }}>
            <Segmented
              value={cfg.floatingButtonPos}
              onChange={(v) => m.set("floatingButtonPos", v)}
              options={[
                { value: "bottom-left", label: "Btm left" },
                { value: "bottom-right", label: "Btm right" },
                { value: "top-left", label: "Top left" },
                { value: "top-right", label: "Top right" },
              ]}
            />
          </div>
        ) : null}
      </Card>
      </ProLock>
    </div>
  )
}

/** Accurate geo-targeting endpoint (Pro). Free plans see a locked upsell. */
/**
 * Cloud consent log (Pro, plan P3 #5): every visitor decision's receipt is kept
 * in the portal for 2 years, exportable as CSV/JSON for an audit.
 */
function ConsentLogCard({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  const account = useAccount()
  const isPro = cfg.plan === "pro"
  const toggle = () => {
    if (!cfg.consentLog) account?.track("feature_used", { feature: "consent_log" })
    m.set("consentLog", !cfg.consentLog)
  }
  return (
    <Card style={{ padding: "6px 16px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "13px 0 2px" }}>
        <Eyebrow>Cloud consent log</Eyebrow>
        {isPro ? null : <ProChip />}
      </div>
      <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginBottom: isPro ? 4 : 0 }}>
        Keep a record of every visitor's choice for 2 years, so you can prove consent in an audit. Download it any time
        from the Consent log page in your dashboard. No IP address, cookie or visitor id is stored.
      </div>
      {isPro ? (
        <Row title="Record consent decisions" desc="Applies after you publish. Paid live domains only." border={false}>
          <Toggle on={cfg.consentLog} onClick={toggle} />
        </Row>
      ) : null}
    </Card>
  )
}

function GeoEndpointCard({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  const isPro = m.canUsePro
  return (
    <Card>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <Eyebrow>Accurate geo-targeting</Eyebrow>
        {isPro ? null : <ProChip />}
      </div>
      <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginBottom: isPro ? 11 : 0 }}>
        By default the banner infers region from the visitor's time zone — instant and free, but fooled by VPNs and
        travel. Point it at a geo endpoint to use the visitor's real country instead.
      </div>
      {isPro ? (
        <>
          <TextInput
            value={cfg.geoEndpoint}
            onChange={(v) => m.set("geoEndpoint", v.trim())}
            placeholder="https://consent-geo.your-worker.workers.dev"
            mono
          />
          <div style={{ fontSize: 11, color: T.ink4, marginTop: 7, lineHeight: 1.5 }}>
            Deploy the free Cloudflare Worker in{" "}
            <span style={{ fontFamily: T.mono, fontSize: 10.5 }}>runtime/cloudflare-worker/</span> and paste its URL.
            Leave blank to use the free heuristic. Applies to “EU / EEA” and “By region” modes.
          </div>
          {cfg.geoEndpoint.trim() && !isPublicHttpsUrl(cfg.geoEndpoint) ? (
            <div style={{ fontSize: 11, color: T.warn, marginTop: 6, lineHeight: 1.5 }}>
              Use an https:// address on a public domain. Other URLs are left out when you publish.
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  )
}

/* -------------------------------------------------------------------------- */
/* A/B consent-rate testing (Pro — Phase 4.1)                                  */
/* -------------------------------------------------------------------------- */

/** A blank starter variant; ids/labels cycle A, B, C, … by position. */
function blankVariant(index: number): CfgVariant {
  const letter = String.fromCharCode(65 + (index % 26))
  return { id: letter, label: `Variant ${letter}`, weight: 1, heading: "", body: "", acceptLabel: "", rejectLabel: "", layout: "" }
}

/**
 * Author an A/B consent-rate test: two or more banner variants that differ only
 * in presentation (copy + layout). The runtime buckets visitors (sticky,
 * weighted) and the Insights tab compares accept/reject rates per variant. Pro.
 */
function AbTestCard({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  const account = useAccount()
  const isPro = m.canUsePro
  const variants = cfg.abVariants

  const patch = (i: number, p: Partial<CfgVariant>) =>
    m.setAbVariants((vs) => vs.map((v, idx) => (idx === i ? { ...v, ...p } : v)))
  const remove = (i: number) => m.setAbVariants((vs) => vs.filter((_, idx) => idx !== i))
  const add = () => m.setAbVariants((vs) => [...vs, blankVariant(vs.length)])
  const toggleEnabled = () => {
    // First time on with too few variants: seed two starters so the test can run.
    if (!cfg.abTestEnabled && variants.length < 2) {
      m.setAbVariants((vs) => [...vs, ...Array.from({ length: 2 - vs.length }, (_, k) => blankVariant(vs.length + k))])
    }
    if (!cfg.abTestEnabled) account?.track("feature_used", { feature: "ab_test" })
    m.setAbEnabled(!cfg.abTestEnabled)
  }

  return (
    <Card style={{ padding: "6px 16px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "13px 0 2px" }}>
        <Eyebrow>A/B testing</Eyebrow>
        {isPro ? null : <ProChip />}
      </div>
      <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginBottom: isPro ? 4 : 0 }}>
        Test two or more banner variants — different copy or layout — and see which one visitors accept most, in
        Insights. Variants change only how the banner looks and reads; what it blocks stays identical.
      </div>

      {isPro ? (
        <>
          <Row title="Run an A/B test" desc="Bucket visitors across the variants below (sticky per visitor)." border={cfg.abTestEnabled}>
            <Toggle on={cfg.abTestEnabled} onClick={toggleEnabled} />
          </Row>

          {cfg.abTestEnabled ? (
            <div style={{ paddingTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
              {variants.map((v, i) => (
                <VariantEditor
                  key={i}
                  v={v}
                  index={i}
                  onPatch={(p) => patch(i, p)}
                  onRemove={variants.length > 2 ? () => remove(i) : undefined}
                />
              ))}
              <div>
                <Button variant="secondary" icon="add" size="sm" onClick={add}>
                  Add variant
                </Button>
              </div>
              {variants.length < 2 ? (
                <div style={{ fontSize: 11, color: T.danger, lineHeight: 1.5 }}>
                  A test needs at least two variants to run.
                </div>
              ) : (
                <div style={{ fontSize: 10.5, color: T.ink4, lineHeight: 1.5 }}>
                  Per-variant accept/reject rates appear in the Insights tab once your analytics endpoint is set.
                </div>
              )}
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  )
}

const VARIANT_LAYOUTS: Array<{ value: CfgVariant["layout"]; label: string }> = [
  { value: "", label: "Inherit" },
  { value: "card", label: "Card" },
  { value: "bar", label: "Bar" },
  { value: "modal", label: "Modal" },
]

/** One variant's editor: identity (label + weight) plus its presentation overrides. */
function VariantEditor({
  v,
  index,
  onPatch,
  onRemove,
}: {
  v: CfgVariant
  index: number
  onPatch: (p: Partial<CfgVariant>) => void
  onRemove?: (() => void) | undefined
}) {
  return (
    <div style={{ border: `1px solid ${T.border}`, borderRadius: T.rLg, padding: "12px 13px", background: T.sunken }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 11 }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: "#fff",
            background: T.accent,
            borderRadius: T.rSm,
            padding: "2px 7px",
            letterSpacing: ".02em",
          }}
        >
          {v.id || String.fromCharCode(65 + index)}
        </span>
        <div style={{ flex: 1 }}>
          <TextInput value={v.label} onChange={(val) => onPatch({ label: val })} placeholder={`Variant ${String.fromCharCode(65 + index)}`} />
        </div>
        <Stepper
          value={`w ${v.weight}`}
          onDec={() => onPatch({ weight: Math.max(0, v.weight - 1) })}
          onInc={() => onPatch({ weight: v.weight + 1 })}
        />
        {onRemove ? (
          <HoverButton
            ariaLabel="Remove variant"
            onClick={onRemove}
            base={{ width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", border: `1px solid ${T.border}`, background: T.surface, borderRadius: T.rSm, cursor: "pointer", color: T.ink3 }}
            hover={{ background: T.dangerSoft, color: T.danger, borderColor: T.danger }}
          >
            <Icon name="delete" size={16} />
          </HoverButton>
        ) : null}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
        <div>
          <Label>Heading override</Label>
          <TextInput value={v.heading} onChange={(val) => onPatch({ heading: val })} placeholder="Inherit base heading" />
        </div>
        <div>
          <Label>Body override</Label>
          <TextInput value={v.body} onChange={(val) => onPatch({ body: val })} placeholder="Inherit base body" multiline />
        </div>
        <div style={{ display: "flex", gap: 9 }}>
          <div style={{ flex: 1 }}>
            <Label>Accept label</Label>
            <TextInput value={v.acceptLabel} onChange={(val) => onPatch({ acceptLabel: val })} placeholder="Inherit" />
          </div>
          <div style={{ flex: 1 }}>
            <Label>Reject label</Label>
            <TextInput value={v.rejectLabel} onChange={(val) => onPatch({ rejectLabel: val })} placeholder="Inherit" />
          </div>
        </div>
        <div>
          <Label>Layout</Label>
          <Segmented<CfgVariant["layout"]> value={v.layout} onChange={(val) => onPatch({ layout: val })} options={VARIANT_LAYOUTS} />
        </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Consent Mode                                                                */
/* -------------------------------------------------------------------------- */

const SIGNAL_ROWS: Array<[string, string]> = [
  ["analytics_storage", "analytics"],
  ["ad_storage", "marketing"],
  ["ad_user_data", "marketing"],
  ["ad_personalization", "marketing"],
  ["functionality_storage", "preferences"],
  ["security_storage", "necessary"],
]

export function ConsentPanel({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Card style={{ display: "flex", alignItems: "flex-start", gap: 13 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.ink, letterSpacing: "-.01em" }}>Google Consent Mode v2</div>
          <div style={{ fontSize: 11.5, color: T.ink3, marginTop: 3, lineHeight: 1.5 }}>
            Emit consent signals to Google tags. We never load Google scripts for you — we only broadcast the state.
          </div>
        </div>
        <Toggle on={cfg.consentMode} onClick={() => m.toggle("consentMode")} />
      </Card>

      {!cfg.consentMode ? (
        <EmptyState
          icon="gpp_maybe"
          title="Consent Mode is off"
          desc="No signals are broadcast while it's off. Turn it on to sync consent with your Google tags."
        >
          <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>
            <Button variant="dark" onClick={() => m.toggle("consentMode")} icon="bolt">
              Enable Consent Mode
            </Button>
          </div>
        </EmptyState>
      ) : (
        <>
          <Card>
            <Eyebrow style={{ marginBottom: 4 }}>Default signal states</Eyebrow>
            <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginBottom: 8 }}>
              Every signal starts denied, then flips to granted per the visitor's choice.
            </div>
            {SIGNAL_ROWS.map(([sig, catId], i) => {
              const granted = catId === "necessary"
              const col = catColor(catId)
              return (
                <div
                  key={sig}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "9px 0",
                    borderBottom: i < SIGNAL_ROWS.length - 1 ? `1px solid ${T.hairline}` : "none",
                  }}
                >
                  <span style={{ flex: 1, fontFamily: T.mono, fontSize: 11.5, color: T.ink2, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {sig}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 600, color: T.ink3, flex: "0 0 auto" }}>
                    <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", background: col }} />
                    {CAT_NAME[catId]}
                  </span>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: granted ? T.successText : T.ink4,
                      width: 58,
                      textAlign: "right",
                      flex: "0 0 auto",
                    }}
                  >
                    {granted ? "Granted" : "Denied"}
                  </span>
                </div>
              )
            })}
          </Card>

          <Card style={{ padding: "6px 16px 8px" }}>
            <Eyebrow style={{ margin: "13px 0 2px" }}>Advanced</Eyebrow>
            <Row title="Wait for update" desc="Delay before tags read the default state.">
              <Stepper
                value={`${cfg.waitForUpdate} ms`}
                onDec={() => m.set("waitForUpdate", Math.max(0, cfg.waitForUpdate - 100))}
                onInc={() => m.set("waitForUpdate", Math.min(2000, cfg.waitForUpdate + 100))}
              />
            </Row>
            <Row title="URL passthrough" desc="Preserve ad click IDs across pages when cookies are denied.">
              <Toggle on={cfg.urlPassthrough} onClick={() => m.toggle("urlPassthrough")} />
            </Row>
            <div style={{ padding: "13px 0 6px" }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>Load Google tag for me (optional)</div>
              <div style={{ fontSize: 11.5, color: T.ink3, margin: "2px 0 9px", lineHeight: 1.45 }}>
                Enter a Google tag id and we'll load gtag.js — blocked until consent. Leave blank if you add your tag in
                Scripts instead.
              </div>
              <TextInput
                value={cfg.googleTagId}
                onChange={(v) => m.set("googleTagId", v)}
                placeholder="G-XXXXXXXXXX"
                mono
              />
            </div>
            {cfg.googleTagId ? (
              <>
                <div style={{ padding: "8px 0 6px" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>Consent Mode type</div>
                  <div style={{ fontSize: 11.5, color: T.ink3, margin: "2px 0 9px", lineHeight: 1.45 }}>
                    {cfg.consentModeImpl === "advanced"
                      ? "Advanced: the tag loads straight away and sends Google only cookieless pings until the visitor accepts, so Google can model conversions."
                      : "Basic: the tag doesn't load at all until the visitor accepts. The safest choice."}
                  </div>
                  <Segmented
                    value={cfg.consentModeImpl}
                    onChange={(v) => m.set("consentModeImpl", v)}
                    options={[
                      { value: "basic", label: "Basic" },
                      { value: "advanced", label: "Advanced" },
                    ]}
                  />
                </div>
                <div style={{ padding: "8px 0 6px" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>Server-side tagging URL (optional)</div>
                  <div style={{ fontSize: 11.5, color: T.ink3, margin: "2px 0 9px", lineHeight: 1.45 }}>
                    Using server-side Google Tag Manager? Enter your tagging server and the tag loads from it and sends hits
                    there. https only.
                  </div>
                  <TextInput
                    value={cfg.serverContainerUrl}
                    onChange={(v) => m.set("serverContainerUrl", v)}
                    placeholder="https://sgtm.example.com"
                    mono
                  />
                </div>
              </>
            ) : null}
          </Card>

          <Card style={{ padding: "6px 16px 8px" }}>
            <Eyebrow style={{ margin: "13px 0 2px" }}>IAB TCF v2.3</Eyebrow>
            <Row title="IAB TCF" desc="Only for sites running programmatic ads. Adds __tcfapi and a TC string for ad vendors.">
              <Toggle on={cfg.tcfEnabled} onClick={() => m.toggle("tcfEnabled")} />
            </Row>
            {cfg.tcfEnabled ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "8px 0 8px" }}>
                <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.45 }}>
                  Ad vendors accept TC strings only from an IAB-registered CMP. Until Consentful's CMP id is set, keep this for testing.
                  Marketing maps to purposes 2, 3, 4 and 7, analytics to 8, 9 and 10, preferences to 5, 6 and 11.
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: T.ink }}>Vendor ids (from the Global Vendor List)</div>
                <TextInput value={cfg.tcfVendorIds} onChange={(v) => m.set("tcfVendorIds", v)} placeholder="755, 793, 1126" mono />
                <div style={{ display: "flex", gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: T.ink, marginBottom: 4 }}>Vendor list version</div>
                    <TextInput value={cfg.tcfVendorListVersion} onChange={(v) => m.set("tcfVendorListVersion", v)} placeholder="0" mono />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: T.ink, marginBottom: 4 }}>CMP id</div>
                    <TextInput value={cfg.tcfCmpId} onChange={(v) => m.set("tcfCmpId", v)} placeholder="0" mono />
                  </div>
                  <div style={{ width: 70 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: T.ink, marginBottom: 4 }}>Country</div>
                    <TextInput value={cfg.tcfPublisherCC} onChange={(v) => m.set("tcfPublisherCC", v)} placeholder="AA" mono />
                  </div>
                </div>
              </div>
            ) : null}
          </Card>
        </>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Scripts                                                                     */
/* -------------------------------------------------------------------------- */

export function ScriptsPanel({ m, onAddScript, onScan }: { m: ConsentfulModel; onAddScript: () => void; onScan: () => void }) {
  const { cfg } = m
  // No scan on Framer (the plugin must not fetch the published site).
  const host = useHost()
  const canScan = !(typeof __CF_NO_CUSTOM_ENDPOINTS__ !== "undefined" && __CF_NO_CUSTOM_ENDPOINTS__) && !!host.scanSite
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 10, background: T.accentSoft, border: `1px solid ${T.accentBorder}`, borderRadius: T.rLg, padding: "12px 13px" }}>
        <Icon name="info" size={18} color={T.accent} style={{ marginTop: 1 }} />
        <div style={{ fontSize: 11.5, color: "#3d5680", lineHeight: 1.5 }}>
          Listed tags stay blocked until the visitor consents to their category. Scripts tagged{" "}
          <span style={{ fontFamily: T.mono, fontSize: 10.5, background: "#e0ebfe", padding: "1px 5px", borderRadius: 4 }}>type="text/plain"</span>{" "}
          are detected automatically.
        </div>
      </div>

      {canScan ? (
        <Button variant="secondary" onClick={onScan} icon="radar" full>
          Scan site for trackers
        </Button>
      ) : null}

      <Card style={{ padding: "6px 16px 14px" }}>
        <Eyebrow style={{ margin: "13px 0 2px" }}>Embedded content</Eyebrow>
        <Row
          title="Block embeds until consent"
          desc="YouTube, Vimeo, TikTok, Instagram, X, Facebook, Spotify, Google Maps and other embeds show a “Load content” placeholder until visitors accept their category."
          border={cfg.blockEmbeds}
        >
          <Toggle on={cfg.blockEmbeds} onClick={() => m.toggle("blockEmbeds")} />
        </Row>
        {cfg.blockEmbeds ? (
          <Row title="Unblocked by" desc="The consent category that loads embeds automatically." border={false}>
            <select
              aria-label="Category that unblocks embeds"
              value={cfg.embedCategory}
              onChange={(e) => m.set("embedCategory", e.target.value)}
              style={{ ...SELECT_BASE, width: 150 }}
            >
              {cfg.categories
                .filter((c) => !c.locked)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </Row>
        ) : null}
      </Card>

      <ProLock locked={!m.canUsePro} note="Listing services and per-service switches in the preference center is part of paid plans.">
      <Card style={{ padding: "6px 16px 14px" }}>
        <Eyebrow style={{ margin: "13px 0 2px" }}>Preference center</Eyebrow>
        <Row
          title="List services under each category"
          desc="Show visitors the individual vendors a category unblocks (name + purpose) in the preferences dialog — more transparent than category names alone."
          border={cfg.showVendors}
        >
          <Toggle on={cfg.showVendors} onClick={() => m.toggle("showVendors")} />
        </Row>
        {cfg.showVendors ? (
          <Row
            title="Per-vendor on/off switches"
            desc="Let visitors turn off individual services within a category. A vendor they disable stays blocked even when its category is accepted."
            border={false}
          >
            <Toggle on={cfg.perVendorToggles} onClick={() => m.toggle("perVendorToggles")} />
          </Row>
        ) : null}
      </Card>
      </ProLock>

      {cfg.scripts.map((s, i) => {
        const col = catColor(s.cat)
        const catLabel = cfg.categories.find((c) => c.id === s.cat)?.name ?? CAT_NAME[s.cat] ?? s.cat
        // Show the host for a `src` script, "inline snippet" for inline code,
        // then the tag id when one was supplied.
        const source = s.type === "inline" ? "inline snippet" : scriptHost(s) || "—"
        const detail = s.id ? `${source} · ${s.id}` : source
        return (
          <div
            key={`${s.name}-${i}`}
            style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rLg, padding: "12px 13px", display: "flex", alignItems: "center", gap: 12, boxShadow: T.shSm }}
          >
            <div style={{ width: 36, height: 36, flex: "0 0 auto", borderRadius: T.rMd, background: T.sunken, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon name="code" size={19} color={T.ink3} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>{s.name}</div>
              <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.ink4, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {detail}
              </div>
            </div>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 600, color: T.ink3, flex: "0 0 auto" }}>
              <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", background: col }} />
              {catLabel}
            </span>
            <HoverButton
              ariaLabel={`Delete ${s.name}`}
              onClick={() => m.deleteScript(i)}
              base={{ width: 28, height: 28, border: "none", background: "transparent", borderRadius: T.rSm, cursor: "pointer", color: "#c2c6ce", display: "flex", alignItems: "center", justifyContent: "center", flex: "0 0 auto" }}
              hover={{ background: T.dangerSoft, color: T.danger }}
            >
              <Icon name="delete" size={18} />
            </HoverButton>
          </div>
        )
      })}

      {cfg.scripts.length === 0 ? (
        <EmptyState icon="code_off" title="No managed scripts" desc="Add a third-party tag here to keep it blocked until visitors give consent." />
      ) : null}

      <DashedAdd label="Add managed script" onClick={onAddScript} />
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Style                                                                       */
/* -------------------------------------------------------------------------- */

const SWATCHES = ["#2F6FED", "#6366F1", "#16A34A", "#0EA5E9", "#F97316", "#111827"]
const POS_OPTS: Array<[string, string]> = [
  ["bottom-left", "Bottom left"],
  ["bottom-right", "Bottom right"],
  ["bottom-center", "Bottom center"],
  ["center", "Center"],
]

/** Mini banner preview for a gallery card. */
function ThemeThumb({ t }: { t: BannerTheme }) {
  const dark = t.mode === "dark"
  const page = dark ? "#1f2430" : "#eef0f3"
  const panel = dark ? "#0f131a" : "#ffffff"
  const line = dark ? "rgba(255,255,255,.28)" : "rgba(16,24,40,.16)"
  const r = Math.min(t.borderRadius, 10) / 2
  const box: CSSProperties =
    t.layout === "bar"
      ? { left: 0, right: 0, bottom: 0, height: "34%", borderRadius: 0 }
      : t.layout === "modal"
        ? { left: "22%", right: "22%", top: "24%", height: "52%", borderRadius: r }
        : {
            bottom: "8%",
            height: "40%",
            width: "52%",
            borderRadius: r,
            ...(t.position === "bottom-right" ? { right: "6%" } : t.position === "bottom-center" ? { left: "24%" } : { left: "6%" }),
          }
  return (
    <div style={{ position: "relative", height: 58, background: page, borderRadius: T.rSm, overflow: "hidden" }}>
      {t.overlay ? <div style={{ position: "absolute", inset: 0, background: "rgba(16,24,40,.28)" }} /> : null}
      <div style={{ position: "absolute", background: panel, boxShadow: "0 1px 3px rgba(16,24,40,.18)", padding: 5, boxSizing: "border-box", display: "flex", flexDirection: "column", justifyContent: "space-between", fontFamily: t.fontFamily, ...box }}>
        <div style={{ height: 3, width: "70%", background: line, borderRadius: 2 }} />
        <div style={{ display: "flex", gap: 3, justifyContent: "flex-end" }}>
          <div style={{ height: 5, width: 12, borderRadius: r / 2, background: line }} />
          <div style={{ height: 5, width: 12, borderRadius: r / 2, background: t.accent }} />
        </div>
      </div>
    </div>
  )
}

/** Theme gallery (plan Tier C #11): one click sets the whole look. */
function ThemeGallery({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  const active = BANNER_THEMES.find(
    (t) =>
      t.accent.toLowerCase() === cfg.accent.toLowerCase() &&
      t.layout === cfg.layout &&
      t.position === cfg.position &&
      t.borderRadius === cfg.radius &&
      t.mode === cfg.theme,
  )?.id
  return (
    <Card>
      <Eyebrow style={{ marginBottom: 4 }}>Theme gallery</Eyebrow>
      <div style={{ fontSize: 11.5, color: T.ink3, marginBottom: 11, lineHeight: 1.45 }}>
        Start from a complete look, then fine-tune it below. Your wording and categories stay as they are.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {BANNER_THEMES.map((t) => {
          const on = active === t.id
          return (
            <div
              key={t.id}
              role="button"
              aria-pressed={on}
              title={t.description}
              onClick={() => m.applyTheme(t.id)}
              style={{ cursor: "pointer", padding: 6, borderRadius: T.rMd, border: on ? `1.5px solid ${t.accent}` : `1px solid ${T.border}`, transition: "border-color .15s" }}
            >
              <ThemeThumb t={t} />
              <div style={{ fontSize: 11.5, marginTop: 6, color: on ? T.ink : T.ink2, fontWeight: on ? 700 : 600 }}>{t.name}</div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

export function StylePanel({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  const A = cfg.accent // banner accent — legitimately used to preview banner colour
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <ProLock locked={!m.canUsePro} note="The free plan publishes the standard bottom-bar design. Themes, colours, layouts and corner styles are part of paid plans.">
      <ThemeGallery m={m} />
      <Card>
        <Eyebrow style={{ marginBottom: 11 }}>Theme</Eyebrow>
        <Segmented
          value={cfg.theme}
          onChange={(v) => m.set("theme", v)}
          options={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
            { value: "auto", label: "Auto" },
          ]}
        />
      </Card>

      <Card>
        <Eyebrow style={{ marginBottom: 12 }}>Accent colour</Eyebrow>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 15 }}>
          <label style={{ position: "relative", width: T.control, height: T.control, borderRadius: T.rMd, overflow: "hidden", cursor: "pointer", boxShadow: `0 0 0 1px rgba(16,24,40,.1)`, flex: "0 0 auto", display: "block" }}>
            <input
              type="color"
              value={A}
              onChange={(e) => m.set("accent", e.target.value)}
              style={{ position: "absolute", top: -8, left: -8, width: 58, height: 58, border: "none", padding: 0, background: "none", cursor: "pointer" }}
            />
          </label>
          <input
            type="text"
            value={A}
            onChange={(e) => m.set("accent", e.target.value)}
            style={{ flex: 1, height: T.control, boxSizing: "border-box", fontFamily: T.mono, fontSize: 13, color: T.ink, background: T.sunken, border: `1px solid ${T.border}`, padding: `0 ${T.controlPadX}px`, borderRadius: T.rMd, textTransform: "uppercase", outline: "none" }}
          />
        </div>
        <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: ".05em", color: T.ink4, marginBottom: 9 }}>PRESETS</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {SWATCHES.map((col) => (
            <div
              key={col}
              role="button"
              aria-label={col}
              onClick={() => m.set("accent", col)}
              style={{
                width: 30,
                height: 30,
                borderRadius: T.rMd,
                background: col,
                cursor: "pointer",
                boxShadow: cfg.accent.toLowerCase() === col.toLowerCase() ? `0 0 0 2px #fff, 0 0 0 4px ${col}` : "0 0 0 1px rgba(16,24,40,.1)",
                transition: "box-shadow .15s",
              }}
            />
          ))}
        </div>
      </Card>

      <Card>
        <Eyebrow style={{ marginBottom: 11 }}>Layout</Eyebrow>
        <div style={{ marginBottom: 15 }}>
          <Segmented
            value={cfg.layout}
            onChange={(v) => m.set("layout", v)}
            options={[
              { value: "card", label: "Floating card" },
              { value: "bar", label: "Bottom bar" },
              { value: "modal", label: "Center modal" },
            ]}
          />
        </div>
        <Eyebrow style={{ marginBottom: 10 }}>Position</Eyebrow>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {POS_OPTS.map(([val, label]) => {
            const active = cfg.position === val && cfg.layout === "card"
            const dot: CSSProperties = { position: "absolute", borderRadius: 3, background: active ? A : "#c5c9d1", width: "42%", height: "22%" }
            if (val === "bottom-left") Object.assign(dot, { left: "10%", bottom: "13%" })
            else if (val === "bottom-right") Object.assign(dot, { right: "10%", bottom: "13%" })
            else if (val === "bottom-center") Object.assign(dot, { left: "29%", bottom: "13%" })
            else Object.assign(dot, { left: "29%", top: "39%" })
            return (
              <div
                key={val}
                role="button"
                onClick={() => {
                  m.set("position", val as never)
                  if (cfg.layout !== "card") m.set("layout", "card")
                }}
              >
                <div style={{ position: "relative", height: 48, borderRadius: T.rSm, background: T.sunken, border: active ? `1.5px solid ${A}` : `1px solid ${T.border}`, cursor: "pointer", transition: "all .15s" }}>
                  <div style={dot} />
                </div>
                <div style={{ fontSize: 11, marginTop: 6, textAlign: "center", color: active ? T.ink : T.ink3, fontWeight: active ? 700 : 500 }}>{label}</div>
              </div>
            )
          })}
        </div>
      </Card>

      <Card>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <Eyebrow>Corner radius</Eyebrow>
          <span style={{ fontFamily: T.mono, fontSize: 12, color: T.ink2 }}>{cfg.radius}px</span>
        </div>
        <input type="range" min={0} max={28} value={cfg.radius} onChange={(e) => m.set("radius", parseInt(e.target.value, 10))} style={{ width: "100%", accentColor: A, height: 4, cursor: "pointer" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "15px 0 3px", marginTop: 8, borderTop: `1px solid ${T.hairline}` }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>Dim the page behind</div>
            <div style={{ fontSize: 11.5, color: T.ink3, marginTop: 2, lineHeight: 1.45 }}>Adds a backdrop overlay to focus attention.</div>
          </div>
          <Toggle on={cfg.overlay} onClick={() => m.toggle("overlay")} />
        </div>
      </Card>
      </ProLock>

      {typeof __CC_NO_CUSTOM_CODE__ !== "undefined" && __CC_NO_CUSTOM_CODE__ ? null : <CustomCssCard m={m} />}
    </div>
  )
}

/** Raw CSS override (Pro). Appended last so it wins over the generated styles. */
function CustomCssCard({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  const isPro = m.canUsePro
  return (
    <Card>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <Eyebrow>Custom CSS</Eyebrow>
        {isPro ? null : <ProChip />}
      </div>
      <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginBottom: isPro ? 11 : 0 }}>
        Fine-tune the banner with your own CSS — it applies to the banner only (every rule is scoped to{" "}
        <span style={{ fontFamily: T.mono, fontSize: 10.5 }}>.cc-root</span>) and can&rsquo;t load anything from other sites:
        external <span style={{ fontFamily: T.mono, fontSize: 10.5 }}>url()</span>, @import and @font-face are removed when you publish.
      </div>
      {isPro ? (
        <TextInput
          value={cfg.customCss}
          onChange={(v) => m.set("customCss", v)}
          placeholder={".cc-banner { box-shadow: 0 8px 40px rgba(0,0,0,.18); }"}
          multiline
          mono
        />
      ) : null}
    </Card>
  )
}

/* -------------------------------------------------------------------------- */
/* Text                                                                        */
/* -------------------------------------------------------------------------- */

/** Localizable copy fields, grouped and in display order (privacy URL is handled separately). */
const TEXT_GROUPS: Array<{ title: string; fields: Array<{ key: LocalizableFieldKey; label: string; multiline?: boolean }> }> = [
  {
    title: "Banner",
    fields: [
      { key: "heading", label: "Banner heading" },
      { key: "body", label: "Banner body", multiline: true },
      { key: "acceptLabel", label: "“Accept all” button" },
      { key: "rejectLabel", label: "“Reject all” button" },
      { key: "manageLabel", label: "“Manage preferences” link" },
      { key: "privacyLabel", label: "Privacy policy link" },
    ],
  },
  {
    title: "Preference center",
    fields: [
      { key: "prefsTitle", label: "Heading" },
      { key: "prefsSubtitle", label: "Subheading", multiline: true },
      { key: "saveLabel", label: "“Save choices” button" },
      { key: "alwaysOnLabel", label: "“Always on” badge" },
      { key: "onLabel", label: "“ON” switch text" },
      { key: "prefsNote", label: "Footer note" },
      { key: "vendorsHeading", label: "Services list heading" },
      { key: "receiptLabel", label: "“Download consent receipt” link" },
      { key: "closeLabel", label: "Close button (screen readers)" },
    ],
  },
  {
    title: "Blocked embeds",
    fields: [
      { key: "embedText", label: "Placeholder text ({service} = YouTube, Maps…)", multiline: true },
      { key: "embedButton", label: "“Load content” button" },
    ],
  },
]

/** Languages the base copy can be declared in (English first). */
const COPY_LANGUAGES: Array<[string, string]> = [["en", "English"], ...COMMON_LANGUAGES]

export function TextPanel({ m }: { m: ConsentfulModel }) {
  const isPro = m.canUsePro
  // Free sites publish Consentful's standard English wording: show exactly that.
  const cfg = isPro ? m.cfg : m.previewCfg
  // "" = the default/base copy; a locale code = editing that translation.
  const [locale, setLocale] = useState("")
  // If the selected locale was removed, fall back to the base copy.
  const editingLocale = locale && cfg.languages.includes(locale) ? locale : ""
  const editingBase = editingLocale === ""
  // Untouched default copy renders in the built-in pack of the language shown.
  const shownLang = editingBase ? cfg.copyLanguage : editingLocale

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 15 }}>
      <LanguageBar m={m} isPro={isPro} editing={editingLocale} onSelect={setLocale} />

      <ProLock locked={!isPro} note="Your own banner text and its language are part of paid plans. The free plan shows Consentful's standard wording in English.">
      <div style={{ display: "flex", flexDirection: "column", gap: 15 }}>
      {editingBase ? (
        <div>
          <Label>Default copy language</Label>
          <select
            value={cfg.copyLanguage}
            onChange={(e) => m.set("copyLanguage", e.target.value)}
            style={SELECT_BASE}
          >
            <option value="">Auto — your site's language</option>
            {COPY_LANGUAGES.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
          <div style={{ fontSize: 11, color: T.ink4, marginTop: 6, lineHeight: 1.5 }}>
            Text you haven't changed is translated automatically into this language. Built-in translations cover every language in this list.
          </div>
        </div>
      ) : null}

      {TEXT_GROUPS.map((g) => (
        <div key={g.title} style={{ display: "flex", flexDirection: "column", gap: 15 }}>
          <Eyebrow>{g.title}</Eyebrow>
          {g.fields.map((f) => {
            const base = packText(shownLang, LOCALE_FIELD_MAP[f.key], cfg[f.key] as string)
            const value = editingBase ? base : m.localeValue(editingLocale, f.key)
            return (
              <div key={f.key}>
                <Label>{f.label}</Label>
                <TextInput
                  value={value}
                  onChange={(v) =>
                    editingBase ? m.set(f.key as never, v as never) : m.setLocaleValue(editingLocale, f.key, v)
                  }
                  {...(editingBase ? {} : { placeholder: base })}
                  multiline={!!f.multiline}
                />
              </div>
            )
          })}
        </div>
      ))}

      <div style={{ display: "flex", flexDirection: "column", gap: 15 }}>
        <Eyebrow>Categories</Eyebrow>
        {cfg.categories.map((c) => {
          const base = packCategory(shownLang, c.id, { label: c.name, description: c.desc })
          const field = (f: "label" | "description") => (editingBase ? base[f] : m.categoryText(editingLocale, c.id, f))
          return (
            <div key={c.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Label>{CAT_NAME[c.id] ?? c.name}</Label>
              <TextInput
                value={field("label")}
                onChange={(v) => m.setCategoryText(editingLocale, c.id, "label", v)}
                {...(editingBase ? {} : { placeholder: base.label })}
              />
              <TextInput
                value={field("description")}
                onChange={(v) => m.setCategoryText(editingLocale, c.id, "description", v)}
                {...(editingBase ? {} : { placeholder: base.description })}
                multiline
              />
            </div>
          )
        })}
      </div>

      </div>
      </ProLock>

      {/* The privacy URL is shared across locales (a URL, not copy). */}
      {editingBase ? (
        <div>
          <Label>Privacy policy URL</Label>
          <TextInput value={m.cfg.privacyUrl} onChange={(v) => m.set("privacyUrl", v)} placeholder="https://" mono />
          <div style={{ fontSize: 11, color: isPlaceholderLink(m.cfg.privacyUrl) || !isSafeLink(upgradeLink(m.cfg.privacyUrl)) ? T.warn : T.ink4, lineHeight: 1.5, marginTop: 6 }}>
            {isPlaceholderLink(m.cfg.privacyUrl)
              ? "This is a sample address. Replace it with your own privacy page, or clear it: sample links are left out when you publish."
              : !isSafeLink(upgradeLink(m.cfg.privacyUrl))
                ? "Use an https:// page on your public domain (or a path like /privacy). Other links are left out when you publish."
                : "Link to your own privacy page. Leave it empty to hide the link."}
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 11, color: T.ink4, lineHeight: 1.5 }}>
          Empty fields fall back to the default copy. The privacy policy URL is shared across all languages —
          edit it on the default tab.
        </div>
      )}
    </div>
  )
}

/** The language selector row: default + added locales + add/remove (Pro-gated). */
function LanguageBar({
  m,
  isPro,
  editing,
  onSelect,
}: {
  m: ConsentfulModel
  isPro: boolean
  editing: string
  onSelect: (code: string) => void
}) {
  const { cfg } = m
  const [adding, setAdding] = useState(false)

  if (!isPro) {
    return (
      <div>
        <Label>Language</Label>
        <div style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "9px 12px", border: `1px solid ${T.border}`, borderRadius: T.rMd, background: T.sunken }}>
          <Icon name="public" size={18} color={T.ink3} />
          <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: T.ink }}>English (default)</span>
          <ProChip />
        </div>
        <div style={{ fontSize: 11, color: T.ink4, marginTop: 6 }}>
          Add more languages with Pro — the banner auto-detects the visitor's locale and shows the right copy.
        </div>
      </div>
    )
  }

  const available = COMMON_LANGUAGES.filter(([code]) => !cfg.languages.includes(code))

  const chip = (code: string, label: string) => {
    const active = editing === code
    return (
      <div
        key={code || "default"}
        role="button"
        onClick={() => onSelect(code)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 10px",
          borderRadius: T.rPill,
          cursor: "pointer",
          fontSize: 12,
          fontWeight: 700,
          border: active ? `1.5px solid ${T.accent}` : `1px solid ${T.border}`,
          color: active ? T.accentText : T.ink2,
          background: active ? T.accentSoft : T.surface,
        }}
      >
        {code === "" ? <Icon name="star" size={14} color={active ? T.accent : T.ink4} /> : null}
        {label}
        {code !== "" ? (
          <span
            role="button"
            aria-label={`Remove ${label}`}
            onClick={(e) => {
              e.stopPropagation()
              if (editing === code) onSelect("")
              m.removeLanguage(code)
            }}
            style={{ display: "inline-flex", marginLeft: 1, color: active ? T.accent : T.ink4 }}
          >
            <Icon name="close" size={14} />
          </span>
        ) : null}
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <Label>Languages</Label>
        <span style={{ fontSize: 11, color: T.ink4 }}>Editing: {editing === "" ? "Default" : languageName(editing)}</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7, alignItems: "center" }}>
        {chip("", "Default")}
        {cfg.languages.map((code) => chip(code, languageName(code)))}
        {available.length > 0 ? (
          adding ? (
            <select
              autoFocus
              defaultValue=""
              onChange={(e) => {
                const code = e.target.value
                if (code) {
                  m.addLanguage(code)
                  onSelect(code)
                }
                setAdding(false)
              }}
              onBlur={() => setAdding(false)}
              style={{ height: 30, borderRadius: T.rPill, border: `1px solid ${T.accent}`, padding: "0 8px", fontSize: 12, fontWeight: 700, color: T.ink, background: T.surface, cursor: "pointer" }}
            >
              <option value="" disabled>
                Choose a language…
              </option>
              {available.map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <HoverButton
              onClick={() => setAdding(true)}
              base={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 11px", borderRadius: T.rPill, border: `1.5px dashed ${T.border2}`, background: T.surface, color: T.ink2, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              hover={{ borderColor: T.accent, color: T.accentText, background: T.accentSoft }}
            >
              <Icon name="add" size={15} />
              Add language
            </HoverButton>
          )
        ) : null}
      </div>
    </div>
  )
}

/**
 * Wraps controls that belong to paid plans. On the free plan they are shown
 * dimmed and cannot be changed, with a PRO chip and a one-line reason, so the
 * editor never lets a site configure something its plan won't publish.
 */
function ProLock({ locked, note, children }: { locked: boolean; note: string; children: React.ReactNode }) {
  if (!locked) return <>{children}</>
  // The free WordPress core carries no key-locked controls: it says where the
  // feature lives (the separate Pro add-on) and shows nothing it can't use.
  if (typeof __CC_FREE_CORE__ !== "undefined" && __CC_FREE_CORE__) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 9, background: T.accentSoft, border: `1px solid ${T.accentBorder}`, borderRadius: T.rLg, padding: "10px 12px" }}>
        <ProChip />
        <div style={{ fontSize: 11.5, color: T.ink2, lineHeight: 1.45 }}>
          {note.replace(/part of paid plans\.?$/i, "part of the Consentful Pro add-on.")}{" "}
          <a href={WORDPRESS_PRO_URL} target="_blank" rel="noopener noreferrer" style={{ color: T.accentText, fontWeight: 700 }}>
            Learn more
          </a>
        </div>
      </div>
    )
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, background: T.accentSoft, border: `1px solid ${T.accentBorder}`, borderRadius: T.rLg, padding: "10px 12px" }}>
        <ProChip />
        <div style={{ fontSize: 11.5, color: T.ink2, lineHeight: 1.45, flex: 1 }}>{note}</div>
        <ProLockUpgrade />
      </div>
      <div aria-disabled {...({ inert: "" } as object)} style={{ display: "flex", flexDirection: "column", gap: 14, opacity: 0.5, pointerEvents: "none", userSelect: "none" }}>
        {children}
      </div>
    </div>
  )
}

/** "Upgrade" on a locked Pro control (hosts with in-plugin accounts only). */
function ProLockUpgrade() {
  const a = useAccount()
  const host = useOptionalHost()
  const { update } = useSettingsContext()
  const linkStyle: CSSProperties = { flexShrink: 0, border: "none", background: "transparent", color: T.accentText, fontSize: 11.5, fontWeight: 700, cursor: "pointer", padding: 0, fontFamily: "inherit" }
  // Plan P4 #2: try every Pro control free; it shows on staging/preview only.
  const canTry = host?.stagingTrial !== false
  const tryPro = () => {
    a?.track("feature_used", { feature: "try_pro_on_staging" })
    update((prev) => ({ ...prev, license: { ...prev.license, tryPro: true } }))
  }
  return (
    <div style={{ display: "flex", gap: 12, flexShrink: 0 }}>
      {canTry ? (
        <button type="button" onClick={tryPro} style={linkStyle} title="Use every Pro control now. It shows on your staging/preview address; your live domain needs a plan.">
          Try free on staging
        </button>
      ) : null}
      {a ? (
        <button type="button" onClick={() => a.openUpgrade("pro_lock")} style={linkStyle}>
          Upgrade
        </button>
      ) : null}
    </div>
  )
}

function ProChip() {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 800, letterSpacing: ".04em", color: T.accentText, background: T.accentSoft, padding: "3px 8px", borderRadius: T.rPill }}>
      <Icon name="lock" size={12} color={T.accentText} />
      PRO
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/* Insights (consent analytics — Pro)                                          */
/* -------------------------------------------------------------------------- */

/** A per-variant / per-region decision sub-bucket from the analytics Worker. */
interface DecisionBucket {
  total: number
  accept: number
  reject: number
  custom: number
}

/** One day's aggregate as returned by the analytics Worker. */
interface DayStat {
  total: number
  accept: number
  reject: number
  custom: number
  categories: Record<string, { granted: number; seen: number }>
  /** Per-A/B-variant sub-counts (Phase 4.1; absent on pre-4.1 Worker data). */
  variants?: Record<string, DecisionBucket>
  /** Per-region sub-counts (Phase 4.1; absent on pre-4.1 Worker data). */
  regions?: Record<string, DecisionBucket>
}

interface StatsResponse {
  days: Record<string, DayStat>
}

/** Summed totals across the fetched window. */
interface Totals {
  total: number
  accept: number
  reject: number
  custom: number
  categories: Record<string, { granted: number; seen: number }>
  variants: Record<string, DecisionBucket>
  regions: Record<string, DecisionBucket>
}

/** Fold one day's `{ id: bucket }` map into an accumulator. */
function foldBuckets(acc: Record<string, DecisionBucket>, day: Record<string, DecisionBucket> | undefined): void {
  for (const [id, b] of Object.entries(day || {})) {
    const cur = acc[id] || { total: 0, accept: 0, reject: 0, custom: 0 }
    cur.total += b.total || 0
    cur.accept += b.accept || 0
    cur.reject += b.reject || 0
    cur.custom += b.custom || 0
    acc[id] = cur
  }
}

function sumDays(stats: StatsResponse): Totals {
  const totals: Totals = { total: 0, accept: 0, reject: 0, custom: 0, categories: {}, variants: {}, regions: {} }
  for (const day of Object.values(stats.days)) {
    totals.total += day.total || 0
    totals.accept += day.accept || 0
    totals.reject += day.reject || 0
    totals.custom += day.custom || 0
    for (const [id, c] of Object.entries(day.categories || {})) {
      const acc = totals.categories[id] || { granted: 0, seen: 0 }
      acc.granted += c.granted || 0
      acc.seen += c.seen || 0
      totals.categories[id] = acc
    }
    foldBuckets(totals.variants, day.variants)
    foldBuckets(totals.regions, day.regions)
  }
  return totals
}

const pct = (n: number, d: number): number => (d > 0 ? Math.round((n / d) * 100) : 0)

export function InsightsPanel({ m }: { m: ConsentfulModel }) {
  const { cfg } = m
  const isPro = m.canUsePro
  const endpoint = cfg.analyticsEndpoint.trim()
  // Requests only ever go to a public https:// endpoint (never http, localhost or an IP).
  const validEndpoint = endpoint !== "" && isPublicHttpsUrl(endpoint)

  const [state, setState] = useState<"idle" | "loading" | "error" | "ok">("idle")
  const [totals, setTotals] = useState<Totals | null>(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    if (!isPro || !validEndpoint) {
      setState("idle")
      setTotals(null)
      return
    }
    let active = true
    setState("loading")
    const base = endpoint.replace(/\/+$/, "")
    fetch(`${base}/stats?days=30`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? (r.json() as Promise<StatsResponse>) : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => {
        if (!active) return
        setTotals(sumDays(data))
        setState("ok")
      })
      .catch(() => {
        if (active) setState("error")
      })
    return () => {
      active = false
    }
  }, [isPro, endpoint, validEndpoint, nonce])

  if (!isPro) {
    return (
      <EmptyState
        icon="query_stats"
        title="Consent analytics is a Pro feature"
        desc="See how many visitors accept, reject or customize — and which categories they allow — over time. Anonymous and cookie-free."
      >
        <div style={{ marginTop: 16 }}>
          <ProChip />
        </div>
      </EmptyState>
    )
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Card>
        <Eyebrow style={{ marginBottom: 8 }}>Analytics endpoint</Eyebrow>
        <TextInput
          value={cfg.analyticsEndpoint}
          onChange={(v) => m.set("analyticsEndpoint", v.trim())}
          placeholder="https://consent-analytics.your-worker.workers.dev"
          mono
        />
        <div style={{ fontSize: 11, color: T.ink4, marginTop: 7, lineHeight: 1.5 }}>
          Deploy the free Worker in{" "}
          <span style={{ fontFamily: T.mono, fontSize: 10.5 }}>runtime/cloudflare-worker/</span> (analytics) and paste
          its URL. The runtime sends an anonymous accept/reject event per decision — no cookies, no IP, no visitor id.
        </div>
      </Card>

      {!endpoint ? (
        <EmptyState icon="insights" title="No data yet" desc="Add your analytics endpoint above to start collecting anonymous consent rates." />
      ) : !validEndpoint ? (
        <EmptyState icon="lock" title="Use a secure public URL" desc="The analytics endpoint must be an https:// address on a public domain (not http, localhost or an IP address). Nothing is sent until it is." />
      ) : state === "loading" ? (
        <Card style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: 28, color: T.ink3, fontSize: 13 }}>
          <Spinner size={14} /> Loading last 30 days…
        </Card>
      ) : state === "error" ? (
        <EmptyState icon="cloud_off" title="Couldn't reach the endpoint" desc="Check the URL is your deployed analytics Worker and that it's reachable.">
          <div style={{ marginTop: 14 }}>
            <Button variant="secondary" icon="refresh" onClick={() => setNonce((n) => n + 1)}>
              Try again
            </Button>
          </div>
        </EmptyState>
      ) : totals && totals.total > 0 ? (
        <InsightsDashboard m={m} totals={totals} onRefresh={() => setNonce((n) => n + 1)} />
      ) : (
        <EmptyState icon="hourglass_empty" title="No decisions recorded yet" desc="Once visitors interact with your banner, their anonymous choices show up here (last 30 days).">
          <div style={{ marginTop: 14 }}>
            <Button variant="secondary" icon="refresh" onClick={() => setNonce((n) => n + 1)}>
              Refresh
            </Button>
          </div>
        </EmptyState>
      )}
    </div>
  )
}

function StatTile({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{ flex: 1, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rLg, padding: "12px 13px", boxShadow: T.shSm }}>
      <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.02em", color }}>{value}</div>
      <div style={{ fontSize: 11, color: T.ink3, fontWeight: 600, marginTop: 2 }}>{label}</div>
    </div>
  )
}

function InsightsDashboard({ m, totals, onRefresh }: { m: ConsentfulModel; totals: Totals; onRefresh: () => void }) {
  const { cfg } = m
  const catName = (id: string) => cfg.categories.find((c) => c.id === id)?.name ?? CAT_NAME[id] ?? id
  return (
    <>
      <div style={{ display: "flex", gap: 10 }}>
        <StatTile label="Decisions" value={String(totals.total)} color={T.ink} />
        <StatTile label="Accept rate" value={`${pct(totals.accept, totals.total)}%`} color={T.success} />
        <StatTile label="Reject rate" value={`${pct(totals.reject, totals.total)}%`} color={T.danger} />
        <StatTile label="Customized" value={`${pct(totals.custom, totals.total)}%`} color={T.accent} />
      </div>

      <Card>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <Eyebrow>Grant rate by category</Eyebrow>
          <HoverButton
            ariaLabel="Refresh"
            onClick={onRefresh}
            base={{ width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", border: `1px solid ${T.border}`, background: T.surface, borderRadius: T.rSm, cursor: "pointer", color: T.ink3 }}
            hover={{ background: T.sunken, color: T.ink }}
          >
            <Icon name="refresh" size={16} />
          </HoverButton>
        </div>
        {Object.keys(totals.categories).length === 0 ? (
          <div style={{ fontSize: 12, color: T.ink3 }}>No optional-category data yet.</div>
        ) : (
          Object.entries(totals.categories).map(([id, c], i, arr) => {
            const rate = pct(c.granted, c.seen)
            const col = catColor(id)
            return (
              <div key={id} style={{ padding: "9px 0", borderBottom: i < arr.length - 1 ? `1px solid ${T.hairline}` : "none" }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: T.ink }}>{catName(id)}</span>
                  <span style={{ fontFamily: T.mono, fontSize: 12, color: T.ink2 }}>{rate}%</span>
                </div>
                <div style={{ height: 7, borderRadius: 4, background: T.sunken, overflow: "hidden" }}>
                  <div style={{ width: `${rate}%`, height: "100%", background: col, borderRadius: 4, transition: "width .3s" }} />
                </div>
              </div>
            )
          })
        )}
        <div style={{ fontSize: 10.5, color: T.ink4, marginTop: 12, lineHeight: 1.5 }}>
          Last 30 days · anonymous, aggregated counts · no cookies or personal data collected.
        </div>
      </Card>

      <BreakdownCard
        title="Accept rate by variant"
        emptyHint="Turn on A/B testing in Behavior to compare banner variants here."
        buckets={totals.variants}
        labelFor={(id) => cfg.abVariants.find((v) => v.id === id)?.label?.trim() || id}
        highlightWinner
      />

      <BreakdownCard
        title="Accept rate by region"
        emptyHint="Region splits appear once visitors from more than one region decide."
        buckets={totals.regions}
        labelFor={(id) => REGION_LABEL[id] ?? id}
      />
    </>
  )
}

/** Friendly names for the runtime's coarse region buckets. */
const REGION_LABEL: Record<string, string> = {
  EU: "EU / EEA",
  UK: "United Kingdom",
  CH: "Switzerland",
  "US-CA": "California",
  OTHER: "Other regions",
  UNKNOWN: "Unknown",
}

/**
 * A ranked accept-rate breakdown over decision sub-buckets (per variant or per
 * region). Sorted by accept rate; when `highlightWinner`, the top bucket with a
 * meaningful sample is badged. Renders nothing but a hint until data exists.
 */
function BreakdownCard({
  title,
  emptyHint,
  buckets,
  labelFor,
  highlightWinner,
}: {
  title: string
  emptyHint: string
  buckets: Record<string, DecisionBucket>
  labelFor: (id: string) => string
  highlightWinner?: boolean
}) {
  const rows = Object.entries(buckets)
    .filter(([, b]) => b.total > 0)
    .map(([id, b]) => ({ id, b, rate: pct(b.accept, b.total) }))
    .sort((a, z) => z.rate - a.rate || z.b.total - a.b.total)

  // A "winner" only when at least two rows compete and the leader has a sample.
  const MIN_WINNER_SAMPLE = 30
  const leader = rows[0]
  const winnerId =
    highlightWinner && rows.length >= 2 && leader && leader.b.total >= MIN_WINNER_SAMPLE ? leader.id : null

  return (
    <Card>
      <Eyebrow style={{ marginBottom: rows.length ? 12 : 8 }}>{title}</Eyebrow>
      {rows.length === 0 ? (
        <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5 }}>{emptyHint}</div>
      ) : (
        rows.map(({ id, b, rate }, i) => (
          <div key={id} style={{ padding: "9px 0", borderBottom: i < rows.length - 1 ? `1px solid ${T.hairline}` : "none" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, display: "flex", alignItems: "center", gap: 6 }}>
                {labelFor(id)}
                {id === winnerId ? (
                  <span style={{ fontSize: 11, fontWeight: 600, color: T.successText }}>
                    Leading
                  </span>
                ) : null}
              </span>
              <span style={{ fontFamily: T.mono, fontSize: 12, color: T.ink2 }}>
                {rate}% · {b.total.toLocaleString()}
              </span>
            </div>
            <div style={{ height: 7, borderRadius: 4, background: T.sunken, overflow: "hidden" }}>
              <div style={{ width: `${rate}%`, height: "100%", background: id === winnerId ? T.success : T.accent, borderRadius: 4, transition: "width .3s" }} />
            </div>
          </div>
        ))
      )}
    </Card>
  )
}

/* -------------------------------------------------------------------------- */
/* Publish                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * "Embed on another site" — surfaces the universal `<script>` embed for the
 * CURRENT config so a Framer user can reuse the exact same banner on a
 * non-Framer site (Wix, Squarespace, Ghost, Carrd, hand-coded, …). It calls the
 * shared {@link buildEmbedSnippet} — the same engine the hosted embed page and
 * the runtime already agree on — so the snippet can never drift from the loader
 * this plugin writes into Framer's own custom code.
 */
type LegalDocKind = "cookie" | "privacy"

/**
 * Generate a Cookie Policy / Privacy Policy from the LIVE config (Phase 4.3).
 * The document is derived from the same config the banner runs on, so it can
 * never drift from the actual banner. ∅-infra: everything is client-side; the
 * author supplies the site facts the config can't (name, contact) and copies or
 * downloads the Markdown.
 */
function LegalDocsCard() {
  const { config } = useSettingsContext()
  const [kind, setKind] = useState<LegalDocKind>("cookie")
  const [siteName, setSiteName] = useState("")
  const [entityName, setEntityName] = useState("")
  const [contactEmail, setContactEmail] = useState("")
  const [copied, setCopied] = useState(false)

  const input = {
    siteName,
    entityName,
    contactEmail,
    effectiveDate: new Date().toISOString().slice(0, 10),
  }
  const doc = kind === "cookie" ? generateCookiePolicy(config, input) : generatePrivacyPolicy(config, input)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(doc.markdown)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  const download = () => {
    try {
      const blob = new Blob([doc.markdown], { type: "text/markdown;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = doc.filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
    } catch {
      /* download unavailable — the copy button still works */
    }
  }

  return (
    <Card>
      <Eyebrow style={{ marginBottom: 8 }}>Legal documents</Eyebrow>
      <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginBottom: 10 }}>
        Generate a cookie / privacy policy straight from your banner settings — the categories, services
        and consent rules below are read from your live config, so the document always matches the banner.
        It's a starting template, not legal advice.
      </div>
      <div style={{ marginBottom: 10, maxWidth: 320 }}>
        <Segmented<LegalDocKind>
          value={kind}
          onChange={setKind}
          options={[
            { value: "cookie", label: "Cookie Policy" },
            { value: "privacy", label: "Privacy Policy" },
          ]}
        />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 6 }}>
        <div>
          <Label>Website name</Label>
          <TextInput value={siteName} onChange={setSiteName} placeholder="Acme" />
        </div>
        <div>
          <Label>Legal entity</Label>
          <TextInput value={entityName} onChange={setEntityName} placeholder="Acme Inc." />
        </div>
      </div>
      <div style={{ marginBottom: 10 }}>
        <Label>Contact email</Label>
        <TextInput value={contactEmail} onChange={setContactEmail} placeholder="privacy@acme.com" />
      </div>
      <textarea
        readOnly
        value={doc.markdown}
        spellCheck={false}
        onFocus={(e) => e.currentTarget.select()}
        style={{
          width: "100%",
          boxSizing: "border-box",
          minHeight: 180,
          resize: "vertical",
          padding: "10px 12px",
          border: `1px solid ${T.border}`,
          borderRadius: T.rMd,
          background: T.sunken,
          color: T.ink,
          fontFamily: T.mono,
          fontSize: 10.5,
          lineHeight: 1.5,
          outline: "none",
        }}
      />
      <div style={{ marginTop: 10, display: "flex", gap: 8 }}>
        <Button variant="primary" size="sm" icon={copied ? "check" : "content_copy"} onClick={copy}>
          {copied ? "Copied" : "Copy Markdown"}
        </Button>
        <Button variant="secondary" size="sm" icon="download" onClick={download}>
          Download .md
        </Button>
      </div>
    </Card>
  )
}

/**
 * Build-time switch for {@link EmbedSnippetCard}. A host build that must not
 * reference the CDN runtime (the WordPress plugin, which bundles its own) defines
 * it as `false`, and the card plus the CDN loader it uses compile out. Undefined
 * everywhere else, which keeps the card.
 */
declare const __CC_EMBED_SNIPPET__: boolean | undefined
const SHOW_EMBED_SNIPPET = typeof __CC_EMBED_SNIPPET__ === "undefined" || __CC_EMBED_SNIPPET__

function EmbedSnippetCard() {
  const { config } = useSettingsContext()
  const [form, setForm] = useState<EmbedForm>("window")
  const [copied, setCopied] = useState(false)
  const snippet = buildEmbedSnippet(config, { form })

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Card>
      <Eyebrow style={{ marginBottom: 8 }}>Embed on another site</Eyebrow>
      <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginBottom: 10 }}>
        Reuse this exact banner on any other site — paste the snippet into that site's{" "}
        <code style={{ fontFamily: T.mono, fontSize: 10.5 }}>&lt;head&gt;</code>. It loads the same
        pinned runtime and carries your current settings.
      </div>
      <div style={{ marginBottom: 10, maxWidth: 320 }}>
        <Segmented<EmbedForm>
          value={form}
          onChange={setForm}
          options={[
            { value: "window", label: "Inline config" },
            { value: "attribute", label: "Single tag" },
          ]}
        />
      </div>
      <textarea
        readOnly
        value={snippet}
        spellCheck={false}
        onFocus={(e) => e.currentTarget.select()}
        style={{
          width: "100%",
          boxSizing: "border-box",
          minHeight: 116,
          resize: "vertical",
          padding: "10px 12px",
          border: `1px solid ${T.border}`,
          borderRadius: T.rMd,
          background: T.sunken,
          color: T.ink,
          fontFamily: T.mono,
          fontSize: 10.5,
          lineHeight: 1.5,
          outline: "none",
        }}
      />
      <div style={{ marginTop: 10 }}>
        <Button variant="primary" size="sm" icon={copied ? "check" : "content_copy"} onClick={copy}>
          {copied ? "Copied" : "Copy snippet"}
        </Button>
      </div>
    </Card>
  )
}

const A11Y_STATUS_STYLE: Record<A11yStatus, { icon: string; color: string; label: string }> = {
  pass: { icon: "check_circle", color: T.success, label: "Pass" },
  warn: { icon: "warning", color: T.warn, label: "Review" },
  fail: { icon: "cancel", color: T.danger, label: "Fix" },
  info: { icon: "info", color: T.ink3, label: "Note" },
}

function AccessibilityCard() {
  const { config } = useSettingsContext()
  const [siteName, setSiteName] = useState("")
  const [copied, setCopied] = useState(false)
  const [badgeCopied, setBadgeCopied] = useState(false)

  const result = auditAccessibility(config)
  const report = generateAccessibilityReport(config, {
    siteName,
    reportDate: new Date().toISOString().slice(0, 10),
  })
  const badgeHtml = buildAccessibilityBadge()

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(report.markdown)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
    }
  }

  const downloadReport = () => {
    try {
      const blob = new Blob([report.markdown], { type: "text/markdown;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = report.filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
    } catch {
      /* download unavailable — the copy button still works */
    }
  }

  const copyBadge = async () => {
    try {
      await navigator.clipboard.writeText(badgeHtml)
      setBadgeCopied(true)
      window.setTimeout(() => setBadgeCopied(false), 1600)
    } catch {
      setBadgeCopied(false)
    }
  }

  const verdictColor = result.passed ? T.success : T.danger
  const verdictBg = result.passed ? T.successSoft : "#fdeaea"
  const verdictBorder = result.passed ? T.successBorder : "#f4c9c9"

  return (
    <Card>
      <Eyebrow style={{ marginBottom: 8 }}>Accessibility</Eyebrow>
      <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginBottom: 10 }}>
        Consentful builds the banner from one accessible template — keyboard operation, focus trapping,
        ARIA roles, reduced-motion support and WCAG AA contrast ship in the runtime. This audit reads your
        live settings and flags anything to fix, then generates a report and a badge you can display.
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: verdictBg,
          border: `1px solid ${verdictBorder}`,
          borderRadius: T.rMd,
          padding: "10px 12px",
          marginBottom: 12,
        }}
      >
        <Icon name={result.passed ? "verified" : "error"} size={18} color={verdictColor} />
        <span style={{ fontSize: 12.5, fontWeight: 700, color: verdictColor }}>
          {result.passed
            ? `Meets WCAG 2.1 AA — ${result.passCount} checks passed${result.warnCount ? `, ${result.warnCount} to review` : ""}`
            : `${result.failCount} issue${result.failCount === 1 ? "" : "s"} to fix before claiming WCAG 2.1 AA`}
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 2, marginBottom: 12 }}>
        {result.checks.map((c, idx) => {
          const s = A11Y_STATUS_STYLE[c.status]
          return (
            <div
              key={c.id}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 9,
                padding: "8px 0",
                borderBottom: idx < result.checks.length - 1 ? `1px solid ${T.hairline}` : "none",
              }}
            >
              <Icon name={s.icon} size={16} color={s.color} style={{ marginTop: 1 }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: T.ink }}>{c.title}</div>
                <div style={{ fontSize: 10.5, color: T.ink3, marginTop: 1, lineHeight: 1.45 }}>{c.detail}</div>
                {c.wcag ? (
                  <div style={{ fontSize: 9.5, color: T.ink3, marginTop: 2, opacity: 0.85 }}>{c.wcag}</div>
                ) : null}
              </div>
              <span style={{ fontSize: 10, fontWeight: 700, color: s.color, whiteSpace: "nowrap", marginTop: 1 }}>{s.label}</span>
            </div>
          )
        })}
      </div>

      <div style={{ marginBottom: 10 }}>
        <Label>Website name (for the report)</Label>
        <TextInput value={siteName} onChange={setSiteName} placeholder="Acme" />
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <Button variant="primary" size="sm" icon={copied ? "check" : "content_copy"} onClick={copyReport}>
          {copied ? "Copied" : "Copy report"}
        </Button>
        <Button variant="secondary" size="sm" icon="download" onClick={downloadReport}>
          Download .md
        </Button>
      </div>

      {result.passed ? (
        <div style={{ borderTop: `1px solid ${T.hairline}`, paddingTop: 12 }}>
          <Label>Accessibility badge</Label>
          <div style={{ fontSize: 11, color: T.ink3, lineHeight: 1.5, margin: "4px 0 10px" }}>
            A self-contained SVG badge for your site — no image host, no request. Paste the HTML anywhere.
          </div>
          <div
            style={{ display: "flex", alignItems: "center", marginBottom: 10 }}
            // The badge is our own generated, static SVG (no author input in the default form).
            dangerouslySetInnerHTML={{ __html: badgeHtml }}
          />
          <Button variant="secondary" size="sm" icon={badgeCopied ? "check" : "content_copy"} onClick={copyBadge}>
            {badgeCopied ? "Copied" : "Copy badge HTML"}
          </Button>
        </div>
      ) : (
        <div style={{ fontSize: 11, color: T.ink3, lineHeight: 1.5 }}>
          Fix the issue{result.failCount === 1 ? "" : "s"} above to unlock the WCAG 2.1 AA badge for your site.
        </div>
      )}
    </Card>
  )
}

/* -------------------------------------------------------------------------- */
/* Banner presets (Pro, plan P3 #6)                                           */
/* -------------------------------------------------------------------------- */

type PresetRow = { id: string; name: string; updatedAt: string }

async function presetsCall<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${PORTAL_API_BASE}/v1/account/presets${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } }
  if (!res.ok) throw new Error(data.error?.message ?? "Couldn't reach Consentful. Try again.")
  return data
}

/**
 * Save this banner as a named preset, or apply one saved earlier: the same
 * banner on every client site, on any platform. The licence key identifies the
 * account; presets never carry a key. Applying keeps this site's licence.
 */
function PresetsCard({ m }: { m: ConsentfulModel }) {
  const { config, update } = useSettingsContext()
  const isPro = m.cfg.plan === "pro"
  const key = config.license.key
  const [items, setItems] = useState<PresetRow[] | null>(null)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    if (!isPro || !key) return
    let live = true
    presetsCall<{ items: PresetRow[] }>("", { licenseKey: key })
      .then((r) => live && setItems(r.items))
      .catch((e: unknown) => live && setNote(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [isPro, key])

  const save = async () => {
    if (!key || !name.trim()) return
    setBusy("save")
    setNote(null)
    try {
      const existing = items?.find((p) => p.name.toLowerCase() === name.trim().toLowerCase())
      const r = await presetsCall<PresetRow>("/save", { licenseKey: key, name: name.trim(), config, ...(existing ? { id: existing.id } : {}) })
      setItems((all) => [r, ...(all ?? []).filter((p) => p.id !== r.id)])
      setName("")
      setNote(existing ? `Updated “${r.name}”.` : `Saved “${r.name}”.`)
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const apply = async (p: PresetRow) => {
    if (!key) return
    setBusy(p.id)
    setNote(null)
    try {
      const r = await presetsCall<{ config: Record<string, unknown> }>("/get", { licenseKey: key, id: p.id })
      const next = parse(JSON.stringify(r.config))
      update((prev) => ({ ...next, license: prev.license }))
      setNote(`Applied “${p.name}”. Check it in the preview, then publish.`)
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <Eyebrow>Presets</Eyebrow>
        {isPro ? null : <ProChip />}
      </div>
      <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginBottom: isPro ? 10 : 0 }}>
        Save this banner and reuse it on your other sites, on any platform. Manage presets on the All sites page of your
        dashboard.
      </div>
      {!isPro ? null : !key ? (
        <div style={{ fontSize: 11.5, color: T.ink3 }}>Activate your licence key to use presets.</div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <div style={{ flex: 1 }}>
              <TextInput value={name} onChange={setName} placeholder="Preset name, e.g. Agency default" />
            </div>
            <Button variant="secondary" size="sm" icon="bookmark_add" loading={busy === "save"} disabled={busy !== null || !name.trim()} onClick={() => void save()}>
              Save
            </Button>
          </div>
          {items && items.length > 0 ? (
            <div style={{ marginTop: 10, display: "flex", flexDirection: "column" }}>
              {items.map((p, i) => (
                <div key={p.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "7px 0", borderTop: i ? `1px solid ${T.hairline}` : "none" }}>
                  <span style={{ fontSize: 12.5, color: T.ink, fontWeight: 600 }}>{p.name}</span>
                  <Button variant="secondary" size="sm" loading={busy === p.id} disabled={busy !== null} onClick={() => void apply(p)}>
                    Apply
                  </Button>
                </div>
              ))}
            </div>
          ) : null}
        </>
      )}
      {note ? <div style={{ fontSize: 11, color: T.ink2, marginTop: 8, lineHeight: 1.5 }}>{note}</div> : null}
    </Card>
  )
}

export function PublishPanel({ m }: { m: ConsentfulModel }) {
  const host = useHost()
  const checklist = ["Configuration is valid", `Runtime pinned to ${host.runtimeVersion}`, "Consent Mode signals default to denied"]
  const injectList = [
    { icon: "data_object", title: "Consent loader in <head>", desc: "A small inline script sets defaults before any tag fires." },
    { icon: "shield", title: "Consent Mode defaults", desc: "All signals start denied for full compliance." },
    {
      icon: "cloud_download",
      ...(host.runtimeDelivery ?? { title: "Runtime via jsDelivr", desc: "~12 KB gzipped, deferred so it never blocks your page." }),
    },
  ]
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ background: T.successSoft, border: `1px solid ${T.successBorder}`, borderRadius: T.rXl, padding: "15px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <Icon name="task_alt" size={20} color={T.success} />
          <span style={{ fontSize: 14, fontWeight: 700, color: T.successText, letterSpacing: "-.01em" }}>Ready to publish</span>
        </div>
        {checklist.map((i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 12, color: "#2f6a48" }}>
            <Icon name="check_circle" size={16} color={T.success} />
            {i}
          </div>
        ))}
      </div>

      <host.PublishAction m={m} />

      <GoLiveNotice from="publish_tab" />

      {(typeof __CF_NO_CUSTOM_ENDPOINTS__ !== "undefined" && __CF_NO_CUSTOM_ENDPOINTS__) || (typeof __CC_FREE_CORE__ !== "undefined" && __CC_FREE_CORE__) ? null : <PresetsCard m={m} />}

      <Card>
        <Eyebrow style={{ marginBottom: 8 }}>What gets added to your site</Eyebrow>
        {injectList.map((i, idx) => (
          <div key={i.title} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "9px 0", borderBottom: idx < injectList.length - 1 ? `1px solid ${T.hairline}` : "none" }}>
            <Icon name={i.icon} size={18} color={T.ink3} style={{ marginTop: 1 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink }}>{i.title}</div>
              <div style={{ fontSize: 11, color: T.ink3, marginTop: 1, lineHeight: 1.4 }}>{i.desc}</div>
            </div>
          </div>
        ))}
      </Card>

      {SHOW_EMBED_SNIPPET && <EmbedSnippetCard />}

      <ProLock locked={!m.canUsePro} note="The policy generator and the accessibility check are part of paid plans.">
      <LegalDocsCard />

      <AccessibilityCard />
      </ProLock>
    </div>
  )
}
