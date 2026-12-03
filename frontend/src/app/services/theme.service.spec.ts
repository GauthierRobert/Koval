import { describe, expect, it } from 'vitest';
import { packSupportsLight, resolveScheme } from './theme.service';

describe('resolveScheme', () => {
  it('follows the chosen mode for packs with a light palette', () => {
    expect(resolveScheme('light', 'default', false)).toBe('light');
    expect(resolveScheme('dark', 'retro', true)).toBe('dark');
    expect(resolveScheme('system', 'modern', true)).toBe('light');
    expect(resolveScheme('system', 'modern', false)).toBe('dark');
  });

  it('keeps dark-only packs dark whatever the mode', () => {
    expect(resolveScheme('light', 'futuristic', false)).toBe('dark');
    expect(resolveScheme('system', 'synthwave', true)).toBe('dark');
  });

  it('assumes custom packs support light', () => {
    expect(packSupportsLight('custom')).toBe(true);
    expect(packSupportsLight('futuristic')).toBe(false);
  });
});
