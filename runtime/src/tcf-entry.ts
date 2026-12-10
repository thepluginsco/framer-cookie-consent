/**
 * Entry of `dist/tcf.min.js`: the IAB TCF engine, built separately so sites
 * without TCF (the default) never download it. It only registers the installer;
 * the runtime's tcf-loader.ts calls it with the runtime's own consent hooks.
 */
import { installTcf } from './tcf.ts';
import type {} from './tcf-loader.ts'; // brings the window.__consentfulTcf declaration

window.__consentfulTcf = installTcf;
