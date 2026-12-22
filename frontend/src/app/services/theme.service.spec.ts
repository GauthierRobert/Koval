import { afterEach, describe, expect, it } from 'vitest';
import {
  packPreview,
  packSupportsLight,
  resolveScheme,
  THEME_PACKS,
  ThemeService,
} from './theme.service';

describe('resolveScheme', () => {
  it('follows the chosen mode for packs with a light palette', () => {
    expect(resolveScheme('light', 'default', false)).toBe('light');
    expect(resolveScheme('dark', 'btc', true)).toBe('dark');
    expect(resolveScheme('system', 'flandrien', true)).toBe('light');
    expect(resolveScheme('system', 'flandrien', false)).toBe('dark');
  });

  it('keeps dark-only packs dark whatever the mode', () => {
    expect(resolveScheme('light', 'pain-cave', false)).toBe('dark');
    expect(resolveScheme('system', 'open-water', true)).toBe('dark');
  });

  it('assumes custom packs support light', () => {
    expect(packSupportsLight('custom')).toBe(true);
    expect(packSupportsLight('pain-cave')).toBe(false);
  });
});

describe('packPreview', () => {
  it('shows the light swatch of every pack that has a light palette', () => {
    for (const pack of THEME_PACKS) {
      expect(!!pack.previewLight).toBe(pack.supportsLight);
      expect(packPreview(pack, 'dark')).toBe(pack.preview);
      expect(packPreview(pack, 'light')).toBe(pack.previewLight ?? pack.preview);
    }
  });
});

describe('ThemeService pack restore', () => {
  afterEach(() => localStorage.clear());

  it('falls back to default when a retired pack is stored', () => {
    localStorage.setItem('theme-pack', 'synthwave');
    const service = new ThemeService();
    let pack: string | undefined;
    service.pack$.subscribe((p) => (pack = p)).unsubscribe();
    expect(pack).toBe('default');
  });

  it('restores every built-in pack', () => {
    for (const { slug } of THEME_PACKS) {
      localStorage.setItem('theme-pack', slug);
      let pack: string | undefined;
      new ThemeService().pack$.subscribe((p) => (pack = p)).unsubscribe();
      expect(pack).toBe(slug);
    }
  });
});
