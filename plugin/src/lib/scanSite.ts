/** Framer's tracker scan: the shared scanner pointed at the published site. */
import { scanPublishedSite, type ScanResult } from "@framer-cookie-consent/shared-ui"

import { getLiveSiteUrl } from "./framer"

export const scanSiteForTrackers = (): Promise<ScanResult> => scanPublishedSite(getLiveSiteUrl)
