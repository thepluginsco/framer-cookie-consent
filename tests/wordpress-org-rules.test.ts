import { describe, expect, it } from 'vitest';
import { usageDataOn, waitsForPublish } from '../shared-ui/src/account/account-context';

// WordPress.org: no tracking without opt-in, nothing sent or opened on load.
describe('WordPress.org rules', () => {
  it('keeps usage data off on WordPress until the user turns it on', () => {
    expect(usageDataOn('wordpress', null)).toBe(false);
    expect(usageDataOn('wordpress', '1')).toBe(false);
    expect(usageDataOn('wordpress', '0')).toBe(true);
  });
  it('leaves the other platforms on until switched off', () => {
    expect(usageDataOn('framer', null)).toBe(true);
    expect(usageDataOn('framer', '1')).toBe(false);
  });
  it('waits for a Publish click before the live trial and plans sheet', () => {
    expect(waitsForPublish('wordpress')).toBe(true);
    expect(waitsForPublish('webflow')).toBe(true);
    expect(waitsForPublish('framer')).toBe(false);
  });
});
