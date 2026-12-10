# Consentful + Google Tag Manager

**Template:** `consentful-consent-mode.tpl`, a GTM web custom template (Tier B #10).

## Set up (web container)
1. GTM → Templates → Tag Templates → New → ⋮ → Import → pick `consentful-consent-mode.tpl` → Save.
2. Tags → New → "Consentful - Consent Mode" → trigger **Consent Initialization - All Pages**.
3. Match the category ids to your banner (defaults `analytics` and `marketing`).
4. Keep Consentful's own Consent Mode switch on. The template sets the defaults early in GTM; Consentful sends `consent update` when the visitor chooses.
5. Optional trigger for your own tags: **Custom Event** `consentful_consent_update`. It carries `consentful_categories` and the four signals.

## Basic vs advanced Consent Mode
- **Basic** (default in Consentful): Google tags wait until the visitor accepts.
- **Advanced:** tags load straight away and send cookieless pings while consent is denied, so Google can model conversions. In Consentful: Consent Mode → Google tag id → Consent Mode type → Advanced. In GTM: fire your Google tag on All Pages with built-in consent checks rather than blocking it.

## Server-side GTM
Enter your tagging server (`https://sgtm.example.com`) under **Server-side tagging URL**. Consentful loads `gtag.js` from it and adds `server_container_url`. Consent state travels on every hit (`gcs` / `gcd`), and server-side tags respect it.

Submitting the template to the Community Template Gallery needs a public GitHub repo with this file plus `metadata.yaml`; that step is Mihir's.
