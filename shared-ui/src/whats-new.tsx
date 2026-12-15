/**
 * "What's new" dialog: shown once to people who already used Consentful when
 * they first open a build with a newer release. New installs get the setup
 * guide instead and never see this (the shell marks the release as seen when
 * onboarding finishes).
 *
 * Bump WHATS_NEW_RELEASE and edit WHATS_NEW_ITEMS for the next release; the
 * dialog then shows once more to everyone who saw the previous one.
 */

import { useEffect, useRef } from "react"

import logoMark from "./assets/logo-mark.svg"
import { useAccount } from "./account/account-context"
import { browserLanguages, detectUiLocale, isRtlLocale, translate, UI_LOCALE_KEY, type UiKey, type UiLocale } from "./i18n"
import { Backdrop, Dialog } from "./modals"
import { T } from "./tokens"
import { Button, HoverButton, Icon } from "./ui"

/** Host data-store key holding the last release id the user has seen. */
export const WHATS_NEW_KEY = "consentful.whatsnew"
/** Current release id. Change it (any new string) to show the dialog again. */
export const WHATS_NEW_RELEASE = "2026-12"

interface WhatsNewItem {
  icon: string
  title: UiKey
  body: UiKey
  /** Only on hosts with the in-plugin Consentful account. */
  accountOnly?: boolean
}

export const WHATS_NEW_ITEMS: readonly WhatsNewItem[] = [
  { icon: "palette", title: "wnThemes", body: "wnThemesSub" },
  { icon: "bookmarks", title: "wnPresets", body: "wnPresetsSub" },
  { icon: "fact_check", title: "wnLog", body: "wnLogSub" },
  { icon: "login", title: "wnAccount", body: "wnAccountSub", accountOnly: true },
  { icon: "translate", title: "wnLocal", body: "wnLocalSub", accountOnly: true },
]

/** Should the dialog show? `onboarded` / `seen` are the raw host data-store values. */
export function shouldShowWhatsNew(onboarded: string | null, seen: string | null): boolean {
  // New install: the setup guide runs instead (and marks this release as seen).
  if (onboarded == null) return false
  return seen !== WHATS_NEW_RELEASE
}

function readSavedLocale(): string | null {
  try {
    return window.localStorage.getItem(UI_LOCALE_KEY)
  } catch {
    return null
  }
}

export function WhatsNew({
  hasAccount,
  onClose,
  onOpenThemes,
}: {
  hasAccount: boolean
  onClose: () => void
  onOpenThemes: () => void
}) {
  const account = useAccount()
  const locale: UiLocale = account?.locale ?? detectUiLocale(readSavedLocale(), browserLanguages())
  const t = (key: UiKey) => translate(locale, key)
  const items = WHATS_NEW_ITEMS.filter((it) => hasAccount || !it.accountOnly)

  // One dialog at a time: on a free live domain the upgrade sheet opens by
  // itself, so this waits until that is closed.
  const waiting = account?.upgrade.open === true
  const shown = useRef(false)
  useEffect(() => {
    if (waiting || shown.current) return
    shown.current = true
    account?.track("whats_new_shown", { release: WHATS_NEW_RELEASE })
  }, [waiting, account])

  if (waiting) return null
  return (
    <Backdrop z={60} onClose={onClose}>
      <Dialog width={452}>
        <div dir={isRtlLocale(locale) ? "rtl" : "ltr"} lang={locale} style={{ display: "contents" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "13px 14px 0", flex: "0 0 auto" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <img src={logoMark} alt="" style={{ width: 20, height: 20, display: "block", objectFit: "contain" }} />
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".05em", color: T.ink4 }}>{t("wnBadge")}</span>
            </div>
            <HoverButton
              onClick={onClose}
              ariaLabel={t("wnDone")}
              base={{ display: "flex", alignItems: "center", border: "none", background: "transparent", color: T.ink3, cursor: "pointer", padding: 5, borderRadius: T.rSm }}
              hover={{ background: T.sunken, color: T.ink }}
            >
              <Icon name="close" size={16} />
            </HoverButton>
          </div>

          <div style={{ padding: "10px 26px 14px", overflowY: "auto", flex: "1 1 auto", minHeight: 0 }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ width: 52, height: 52, margin: "2px auto 14px", borderRadius: 16, background: T.iris, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 10px 24px rgba(42,14,110,.28), inset 0 0 0 1px rgba(0,0,0,.05)" }}>
                <Icon name="auto_awesome" size={26} color={T.indigo} />
              </div>
              <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-.02em", color: T.ink }}>{t("wnTitle")}</div>
              <div style={{ fontSize: 12.5, color: T.ink3, lineHeight: 1.55, margin: "6px auto 0", maxWidth: 340 }}>{t("wnSub")}</div>
            </div>

            <div style={{ marginTop: 18, border: `1px solid ${T.border}`, borderRadius: T.rLg, overflow: "hidden" }}>
              {items.map((it, i) => (
                <div key={it.title} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 14px", borderTop: i === 0 ? "none" : `1px solid ${T.hairline}` }}>
                  <div style={{ width: 32, height: 32, flex: "0 0 auto", borderRadius: T.rMd, background: T.accentSoft, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Icon name={it.icon} size={18} color={T.accent} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>{t(it.title)}</div>
                    <div style={{ fontSize: 11.5, color: T.ink3, lineHeight: 1.5, marginTop: 2 }}>{t(it.body)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, padding: "14px 20px", borderTop: `1px solid ${T.hairline}`, background: T.ground, flex: "0 0 auto" }}>
            <Button
              variant="secondary"
              onClick={() => {
                account?.track("whats_new_clicked", { release: WHATS_NEW_RELEASE, target: "theme" })
                onOpenThemes()
              }}
            >
              {t("wnTry")}
            </Button>
            <Button variant="primary" onClick={onClose} iconRight="check">
              {t("wnDone")}
            </Button>
          </div>
        </div>
      </Dialog>
    </Backdrop>
  )
}
