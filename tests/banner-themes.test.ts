/** Tier C #11: every gallery theme survives mergeConfig unchanged. */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { BANNER_THEMES, mergeConfig } from '@framer-cookie-consent/shared';

test('theme ids are unique', () => {
  assert.equal(new Set(BANNER_THEMES.map((t) => t.id)).size, BANNER_THEMES.length);
});

test('every theme is a valid config (nothing dropped by mergeConfig)', () => {
  for (const t of BANNER_THEMES) {
    const c = mergeConfig({
      theme: { accent: t.accent, mode: t.mode, borderRadius: t.borderRadius, fontFamily: t.fontFamily },
      banner: { layout: t.layout, position: t.position, overlay: t.overlay },
    });
    assert.equal(c.theme.accent, t.accent, t.id);
    assert.equal(c.theme.mode, t.mode, t.id);
    assert.equal(c.theme.borderRadius, t.borderRadius, t.id);
    assert.equal(c.theme.fontFamily, t.fontFamily, t.id);
    assert.equal(c.banner.layout, t.layout, t.id);
    assert.equal(c.banner.position, t.position, t.id);
  }
});
