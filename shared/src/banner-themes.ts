/**
 * Banner theme gallery (plan Tier C #11): complete looks a site owner applies
 * in one click (colours, corners, font, layout, position). Pure data so the
 * editor, the portal and docs can all show the same list.
 */
import type { BannerLayout, BannerPosition, ThemeMode } from './config-schema.js';

export interface BannerTheme {
  id: string;
  name: string;
  /** One line for the gallery card. */
  description: string;
  accent: string;
  mode: ThemeMode;
  borderRadius: number;
  fontFamily: string;
  layout: BannerLayout;
  position: BannerPosition;
  overlay: boolean;
}

export const BANNER_THEMES: readonly BannerTheme[] = [
  { id: 'classic', name: 'Classic', description: 'Clean card in the corner, follows your site font.', accent: '#2563eb', mode: 'light', borderRadius: 12, fontFamily: 'inherit', layout: 'card', position: 'bottom-left', overlay: false },
  { id: 'midnight', name: 'Midnight', description: 'Dark card for dark sites.', accent: '#a78bfa', mode: 'dark', borderRadius: 14, fontFamily: 'inherit', layout: 'card', position: 'bottom-right', overlay: false },
  { id: 'editorial', name: 'Editorial', description: 'Full-width bar with a serif voice.', accent: '#111827', mode: 'light', borderRadius: 0, fontFamily: 'Georgia, "Times New Roman", serif', layout: 'bar', position: 'bottom-center', overlay: false },
  { id: 'soft', name: 'Soft', description: 'Rounded and friendly, centred at the bottom.', accent: '#db2777', mode: 'light', borderRadius: 22, fontFamily: 'inherit', layout: 'card', position: 'bottom-center', overlay: false },
  { id: 'focus', name: 'Focus', description: 'Centre modal that asks before anything loads.', accent: '#059669', mode: 'auto', borderRadius: 16, fontFamily: 'inherit', layout: 'modal', position: 'center', overlay: true },
  { id: 'mono', name: 'Mono', description: 'Monospace, square corners, developer feel.', accent: '#0f172a', mode: 'light', borderRadius: 2, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', layout: 'card', position: 'bottom-left', overlay: false },
  { id: 'sunset', name: 'Sunset', description: 'Warm orange accent, auto light/dark.', accent: '#ea580c', mode: 'auto', borderRadius: 12, fontFamily: 'inherit', layout: 'card', position: 'bottom-right', overlay: false },
  { id: 'night-bar', name: 'Night bar', description: 'Dark full-width bar.', accent: '#38bdf8', mode: 'dark', borderRadius: 0, fontFamily: 'inherit', layout: 'bar', position: 'bottom-center', overlay: false },
];

export function findBannerTheme(id: string): BannerTheme | undefined {
  return BANNER_THEMES.find((t) => t.id === id);
}
