import { describe, expect, it } from 'vitest';
import { readableTextOn } from './readable-text.util';

describe('readableTextOn', () => {
  it('uses white on deep colours', () => {
    expect(readableTextOn('#a93226')).toBe('#ffffff');
    expect(readableTextOn('#1e3a8a')).toBe('#ffffff');
  });

  it('uses near-black on light colours', () => {
    expect(readableTextOn('#5db24a')).toBe('#111114');
    expect(readableTextOn('#ce8319')).toBe('#111114');
    expect(readableTextOn('#fff')).toBe('#111114');
  });

  it('falls back to white for non-hex input', () => {
    expect(readableTextOn('oklch(0.7 0.1 30)')).toBe('#ffffff');
  });
});
