=== Consentful — Cookie Consent ===
Contributors: thepluginsco
Tags: cookie consent, gdpr, ccpa, cookie banner, consent mode
Requires at least: 6.3
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 0.4.5
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Lightweight cookie consent banner with Google Consent Mode v2 and real script blocking. GDPR and CCPA ready.

== Description ==

Consentful adds a cookie consent banner to your WordPress site that blocks tracking scripts until visitors agree and tells Google what they chose through Consent Mode v2.

You design the banner in wp-admin. When you publish, the plugin loads the banner script, which ships inside the plugin, on your site with your settings.

* **Compliant by default.** Opt-in consent for GDPR, opt-out for CCPA, or Auto to switch by visitor region. Reject all sits next to Accept all, nothing is pre-ticked, and Global Privacy Control and Do Not Track are respected.
* **Real script blocking.** Trackers such as Google Analytics, Meta Pixel and Hotjar stay off until their category is allowed, then start with no page reload.
* **Embeds held until consent.** Turn on embed blocking and YouTube, Vimeo, TikTok, Instagram, X, Facebook, Spotify, Google Maps and other embeds show a "Load content" placeholder until the visitor allows their category.
* **Google Consent Mode v2, built in.** Ad and analytics signals are set to denied before Google tags load and updated when a visitor chooses.
* **Tracker detection.** The plugin reads your list of active plugins to suggest which trackers to manage.
* **Private.** Visitors' choices stay in their own browser. They reach Consentful's servers only if you turn on the optional cloud consent log (paid plans).

= Free and paid plans =

Consentful is free on preview and staging sites (localhost, *.local and *.test, WP Engine staging addresses, staging., dev., demo., test. and preview. subdomains, and bare IP addresses), with no key. When you publish on a live domain without a plan, the basic banner shows for 14 days while you choose one. After that, a live domain needs a plan: upgrade or sign in from the plugin, or paste a license key from [consentful.theplugins.co](https://consentful.theplugins.co). Sites activated with a free key before 21 November 2026 keep the free banner on their live domain.

* **Free (preview and staging sites):** GDPR and CCPA consent, Google Consent Mode v2, script and embed blocking by category, and a Consentful-branded bottom bar with the standard English wording and the four standard categories.
* **Paid plans:** every layout and theme, your own wording in 29 languages, custom categories, custom CSS (scoped to the banner; it can't load anything from other sites), geo-targeting (automatic opt-in or opt-out by region), a preference center with per-service toggles, multiple languages, A/B consent-rate testing, consent insights, a theme gallery, saved presets, an optional cloud consent log, a cookie- and privacy-policy generator, a WCAG 2.1 AA accessibility check, plus extra sites on any paid plan ($5/month or $49/year each). Every plan shows a small "Powered by Consentful" credit.

Consentful is an independent product of The Plugins Company. It is not affiliated with, endorsed by or sponsored by Google, Meta or Hotjar.

== External services ==

= Consentful licensing service =

The plugin uses Consentful's licensing service at consentful.theplugins.co, operated by The Plugins Company.

* **License key:** when you activate a key, and again when the settings screen opens to re-check it, the plugin sends your license key and your site's domain. No site content is sent.
* **14-day live trial:** when you press Publish on a live domain with no key, the plugin requests a free trial key. It sends your site's domain, a random install id and a hash of basic browser details (such as browser version, language, screen size and time zone), which limits repeat trials.
* **Account (optional):** if you upgrade or sign in from the plugin, it sends the email address you enter, or opens the sign-in page in your browser. Payment happens on our checkout page, not in WordPress.
* **Presets (optional, paid plans):** when you save a banner as a preset, its settings are stored in your Consentful account so you can apply them to another site.
* **Usage data (off unless you turn it on):** "Share anonymous usage data" on the License tab sends which features you use, with the plugin version, your language, a random install id and your license key if you have one. No site content or visitor data.
* **When you deactivate (optional answer):** Deactivate asks why, in one tap. If you pick a reason, the plugin sends only that reason code, the plugin version and an anonymous install id. Your domain and site content are not sent. "Prefer not to say" sends nothing.
* **From your site:** the banner sends your site's domain to check which plan is active, and loads its language packs and images from cdn.jsdelivr.net.
* **Cloud consent log (off unless you turn it on, paid plans):** the banner sends a receipt of each visitor's choice: the categories and services allowed, the time, your site's address, your privacy policy link, the browser language and a random receipt id. It contains no IP address, cookie or visitor id.
* [Terms of Service](https://consentful.theplugins.co/terms), [Privacy Policy](https://consentful.theplugins.co/privacy).

= Google tag (gtag.js), only if you enable it =

If you enter a Google tag ID (for example a GA4 measurement ID) in the plugin's Consent Mode settings, the banner loads Google's tag script for you. It stays blocked until the visitor allows the matching cookie category. With no tag ID set, nothing is loaded from Google.

* **What is sent, and when:** after the visitor allows the category, their browser requests https://www.googletagmanager.com/gtag/js with your tag ID. From then on Google's tag sends what Google Analytics / Google Ads normally collect (page address, IP address, browser details and the consent state).
* **Provider:** Google LLC. [Terms of Service](https://policies.google.com/terms), [Privacy Policy](https://policies.google.com/privacy).

= Scripts you add yourself =

Consentful blocks and unblocks the third-party scripts **you** list in the plugin (for example Google Analytics or Meta Pixel). Those scripts load from their own providers only after a visitor allows their category, and those providers' terms apply. The plugin's list of known trackers only fills in a script address and a privacy-policy link when you pick one. It loads nothing by itself.

== Installation ==

1. Upload the plugin through **Plugins → Add New → Upload Plugin**, or unzip it into `/wp-content/plugins/`, and activate it.
2. Open **Settings → Consentful**.
3. Design your banner, add the scripts you want blocked until consent, and press **Publish**.

== Frequently Asked Questions ==

= Is it free? =

It is free on preview and staging sites, with no key. A live domain gets the basic banner for 14 days after you publish, then needs a plan from consentful.theplugins.co. Sites activated with a free key before 21 November 2026 keep the free banner on their live domain.

= Do I need to set anything up in Google Tag Manager? =

No. Consent Mode v2 defaults and updates are sent by the banner itself.

= Does the banner show a "Powered by Consentful" credit? =

Yes, a small credit on every plan, free and paid.

= Where are visitors' choices stored? =

In the visitor's own browser. Consentful's servers receive them only if you turn on the optional cloud consent log (paid plans).

= What happens when I remove the banner or uninstall the plugin? =

Removing the banner takes it off your site straight away. Uninstalling the plugin deletes the options it stored.

== Screenshots ==

1. The banner editor with its live preview.
2. Embed blocking: a video waits behind "Load content" until the visitor allows it.
3. Google Consent Mode v2 signals, denied by default, and the tags that wait.
4. Theme gallery: eight looks to start from (paid plans).
5. The banner in the visitor's language, 29 built in (paid plans).
6. Presets: save a banner and apply it to your next site (paid plans).
7. The cloud consent log and the choices visitors see (paid plans).

== Source code ==

The admin screen (`assets/consentful-admin.js`) and the banner script (`assets/runtime/consent.min.js`) are compiled bundles. Their source is at https://github.com/thepluginsco/framer-cookie-consent (`apps/wordpress-plugin`, `shared-ui`, `shared`, `runtime`).

Bundled fonts: Plus Jakarta Sans and JetBrains Mono (SIL Open Font License 1.1), Material Symbols (Apache License 2.0).

== Changelog ==

= 0.4.5 =
* New: theme gallery with eight ready-made banner looks (paid plans).
* New: presets. Save a banner and apply it to your other sites (paid plans).
* New: optional cloud consent log, off by default (paid plans).
* New: sign in or upgrade inside the plugin. Your plan is applied without copying a key.
* New: scan your published site for known trackers from the Scripts tab.
* New: advanced Google Consent Mode, server-side Google Tag Manager address and optional IAB TCF support, all off by default.
* New: publish on a live domain without a plan and the basic banner shows for 14 days while you choose one.
* New: an optional one-tap question when you deactivate. "Prefer not to say" sends nothing.
* Anonymous usage data is off unless you turn it on (License tab).
* Fix: the "Powered by" logo now shows on dark banners.

= 0.4.4 =
* Free on preview and staging sites with no key; a live domain needs a plan. Sites activated with a free key before 21 November 2026 keep the free banner on their live domain.
* Fix: optional categories in opt-in mode can never be published pre-ticked.
* Fix: on a site that is not activated, the banner no longer applies implied consent or Global Privacy Control on the visitor's behalf.

= 0.4.3 =
* Fix: reopening Cookie Settings now shows the visitor's saved choices. Before, every optional switch showed its default position, and saving them unchanged could withdraw consent the visitor had given.

= 0.4.2 =
* WordPress.org now gets the full plugin: license activation (a free key is available), paid plans, custom CSS and custom scripts, and the "Embed on another site" snippet.
* Fix: with the modal layout, the dimmed page overlay now closes together with the banner.
* The privacy policy link starts empty and is left out of the banner until you add your own page. Sample addresses such as yoursite.com are never published.

= 0.4.1 =
* New: embed blocking. YouTube, Vimeo, TikTok, Instagram, X, Facebook, Spotify, Google Maps and other embeds can be held behind a "Load content" placeholder until the visitor allows their category (Scripts tab). Included on every plan.

= 0.4.0 =
* License activation, the License tab and paid features are back in the plugin.
* Custom CSS and custom managed scripts are back. Every value is validated before it is published, and custom CSS is scoped to the banner with no external resources.
* Free plan: a Consentful-branded bottom bar in English. Paid plans unlock your own design, wording, languages and categories.
* The "Embed on another site" snippet is back on the Publish tab.
* Licensing now goes through consentful.theplugins.co.

= 0.3.1 =
* No custom CSS or custom JavaScript: managed scripts are chosen from a list of known vendors, and you enter only the tag ID — the plugin builds the tag.
* Custom CSS removed (use Appearance → Customize → Additional CSS instead).

= 0.3.0 =
* No license key or activation: the plugin is free and fully functional, and never contacts a Consentful server.
* Pro features moved to the separate Consentful Pro add-on.

= 0.2.0 =
* The banner script and its images now ship inside the plugin. Nothing is loaded from a CDN.
* Banner settings are stored as JSON and printed with WordPress script APIs.
* Added Settings and Plans links on the Plugins screen.
* The "Powered by Consentful" credit is now off unless you turn it on.

= 0.1.0 =
* First release.

== Upgrade Notice ==

= 0.4.5 =
Theme gallery, presets, in-plugin sign-in, tracker scanning and a fix for the logo on dark banners.

= 0.4.4 =
A live domain now needs a plan; preview and staging sites stay free. Sites activated with a free key before 21 November 2026 are not affected.

= 0.4.3 =
Fixes Cookie Settings showing optional categories as off after a visitor accepted them.

= 0.4.2 =
This version needs a license key. Get a free key at consentful.theplugins.co and activate it on the License tab: until then the banner stays hidden on your live site.
