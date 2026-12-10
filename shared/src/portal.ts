/**
 * Single source of truth for WHERE (and with what public key) both the runtime
 * and the plugin talk to the Consentful licensing portal.
 *
 * - The **runtime** (published site) calls {@link ENTITLEMENT_PATH} at boot,
 *   keyed by hostname, to fetch a domain-scoped ES256 token it verifies offline
 *   against {@link JWKS_PATH}.
 * - The **plugin** (Framer editor) calls {@link ACTIVATE_PATH} to register the
 *   site's published domain against a license key the user pastes (an
 *   "activation" — it creates/renews a site seat).
 *
 * Both hosts MUST agree on the API origin + publishable key, so they live here
 * rather than being duplicated. All values are global to Consentful (not
 * per-site) and safe to ship in the public runtime bundle: {@link PORTAL_PUBLISHABLE_KEY}
 * is a PUBLISHABLE (non-secret) key that only authorizes the public read/activate
 * endpoints, which act on a domain the caller already controls.
 *
 * {@link PORTAL_PUBLISHABLE_KEY} must equal the portal API's
 * `PLUGIN_PUBLIC_API_KEY` env var (DEPLOY.md §1).
 */

/** Customer-facing portal/dashboard origin (where users buy + manage licenses). */
export const PORTAL_DASHBOARD_URL = 'https://consentful.theplugins.co';

/**
 * Production licensing-API origin (no trailing slash). This is deliberately the
 * portal's own domain, NOT the API host: the portal proxies the licensing paths
 * to wherever its `API_URL` env var points (Cloudflare Workers today). Shipped
 * runtimes and plugins therefore never need a re-release when the API moves —
 * only that one portal env var changes. A site config MAY override this per-site
 * (see `config.license.portalApiBaseUrl`) to point at staging.
 */
export const PORTAL_API_BASE = PORTAL_DASHBOARD_URL;

/**
 * Cloud consent log intake (plan P3 #5, Pro). The editor's "Cloud consent log"
 * switch sets `receipts.endpoint` to this; the portal stores receipts only for
 * domains on a paid plan.
 */
export const CONSENT_LOG_URL = `${PORTAL_API_BASE}/v1/consent-log`;

/**
 * Publishable (non-secret) API key sent as `x-api-key` to the public portal
 * endpoints. Same key for every Consentful site; must match the API's
 * `PLUGIN_PUBLIC_API_KEY`. Not a secret — it only scopes requests to Consentful.
 */
export const PORTAL_PUBLISHABLE_KEY = 'cnsnt_pk_-u8h4YMytVe1RLH5MEqWyTFI';

/** Read-only entitlement endpoint (POST, `x-api-key`, `{ domain }` → token). */
/**
 * Where the WordPress free plugin points people for the Pro add-on (a separate
 * plugin sold and downloaded from the dashboard, never from WordPress.org).
 */
export const WORDPRESS_PRO_URL = 'https://consentful.theplugins.co/docs/platforms/wordpress#pro';

/** Path of the licensing API's keyless site-entitlement endpoint. */
export const ENTITLEMENT_PATH = '/public/site-entitlement';

/** Public JWKS the entitlement token is verified against (GET). */
export const JWKS_PATH = '/.well-known/jwks.json';

/**
 * Site-activation endpoint (POST, `x-api-key`, `{ licenseKey, domain }`) — the
 * plugin registers a published domain as a seat on the license. Returns
 * `{ ok, plan, tier, whiteLabel, reason }` (see the plugin's portal client).
 */
export const ACTIVATE_PATH = '/public/site-activate';

/**
 * Free preview / staging / local hosts. The FREE plan runs here with no key and
 * no activation (and never uses a site slot), so anyone can build and test the
 * banner before paying. A live/custom domain needs a paid plan. Mirrors the
 * portal's `normalizeDomain` dev list
 * (`consentful-portal/packages/utils/src/domain.ts`); keep the two in sync.
 */
const PREVIEW_SUFFIXES = [
  '.framer.app',
  '.framer.website',
  '.framer.media',
  '.webflow.io',
  '.wixsite.com',
  '.editorx.io',
  '.wixstudio.io',
  '.squarespace.com',
  '.myshopify.com',
  '.wpengine.com',
  '.wpenginepowered.com',
  '.local',
  '.test',
  '.localhost',
];
const PREVIEW_EXACT = ['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0'];

/**
 * Staging / demo sub-domains of a real domain, e.g. `staging.example.com`,
 * `demo.client.co.uk`. Matched on the FIRST label only, and only when there are
 * at least three labels, so `staging.com` itself is not a preview host.
 */
const PREVIEW_SUBDOMAIN_LABELS = ['staging', 'stage', 'demo', 'dev', 'test', 'preview', 'sandbox'];

/** Local development suffixes (a subset of {@link PREVIEW_SUFFIXES}). */
const LOCAL_SUFFIXES = ['.local', '.test', '.localhost'];

/**
 * Whether `host` is a local development host (localhost, `*.local`, `*.test`,
 * IPs). These never ask the licensing API: nobody visits them but the builder.
 * Platform addresses (`*.framer.app`, ...) are NOT local: they need an activated
 * key like any site, they just never use a site slot.
 *
 * @param host - A hostname as reported by `location.hostname` (any case).
 */
export function isLocalHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/\.$/, '');
  if (!h) return false;
  if (PREVIEW_EXACT.indexOf(h) !== -1) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true;
  for (const s of LOCAL_SUFFIXES) {
    if (h === s.slice(1) || h.endsWith(s)) return true;
  }
  return false;
}

/**
 * Whether `host` is a free preview/staging/local host (see {@link PREVIEW_SUFFIXES}).
 * Bare IPv4 addresses count too (self-hosted staging boxes).
 *
 * @param host - A hostname as reported by `location.hostname` (any case).
 */
export function isPreviewHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/\.$/, '');
  if (!h) return false;
  if (PREVIEW_EXACT.indexOf(h) !== -1) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true;
  for (const s of PREVIEW_SUFFIXES) {
    if (h === s.slice(1) || h.endsWith(s)) return true;
  }
  // `staging.example.com`, `dev2.example.com` (3+ labels, first label only)
  const m = /^([a-z]+)\d*\.[^.]+\.[^.]+/.exec(h);
  return !!m && PREVIEW_SUBDOMAIN_LABELS.indexOf(m[1] as string) !== -1;
}
