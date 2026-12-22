import { Injectable } from '@angular/core';
import { BehaviorSubject, combineLatest, map } from 'rxjs';

export type ColorScheme = 'dark' | 'light';
export type ColorSchemeMode = 'dark' | 'light' | 'system';

/**
 * Built-in theme packs. Each is a self-contained SCSS file in
 * `src/styles/themes/`. To add a new built-in, drop a file there
 * and add its slug here. Custom AI-generated packs use the
 * 'custom' slug and inject tokens at runtime — see applyCustomTokens().
 */
export type ThemePack =
  | 'default'
  | 'btc'
  | 'pain-cave'
  | 'maillot-jaune'
  | 'fluo-90s'
  | 'carbo-loading'
  | 'recovery'
  | 'open-water'
  | 'flandrien'
  | 'custom';

export interface ThemePackMeta {
  slug: ThemePack;
  labelKey: string; // i18n key (or fallback label)
  fallbackLabel: string;
  supportsLight: boolean;
  /** Swatch colours for the picker; `accent` may be a gradient (stripes, flags). */
  preview: ThemePackPreview;
  /** The same swatch in the light scheme; absent for dark-only packs. */
  previewLight?: ThemePackPreview;
}

export interface ThemePackPreview {
  bg: string;
  accent: string;
  surface: string;
  text: string;
}

export const THEME_PACKS: readonly ThemePackMeta[] = [
  {
    slug: 'default',
    labelKey: 'SETTINGS.THEME_PACK_DEFAULT',
    fallbackLabel: 'Default',
    supportsLight: true,
    preview: {
      bg: '#0a0a0f',
      accent: 'oklch(0.75 0.18 65)',
      surface: '#14141b',
      text: '#ececf1',
    },
    previewLight: {
      bg: '#f8f8fc',
      accent: 'oklch(0.75 0.18 65)',
      surface: '#ffffff',
      text: '#1a1a2e',
    },
  },
  {
    slug: 'btc',
    labelKey: 'SETTINGS.THEME_PACK_BTC',
    fallbackLabel: 'BTC Brussels',
    supportsLight: true,
    preview: {
      bg: '#0a0a0a',
      accent:
        'linear-gradient(160deg, #fff 0 12%, #3cb4e6 12% 31%, #f0643c 31% 50%, #efc23e 50% 69%, #c8336a 69% 88%, #fff 88%)',
      surface: '#141414',
      text: '#f7f7f7',
    },
    previewLight: {
      bg: '#f6f6f4',
      accent:
        'linear-gradient(160deg, #fff 0 12%, #3cb4e6 12% 31%, #f0643c 31% 50%, #efc23e 50% 69%, #c8336a 69% 88%, #fff 88%)',
      surface: '#ffffff',
      text: '#111111',
    },
  },
  {
    slug: 'pain-cave',
    labelKey: 'SETTINGS.THEME_PACK_PAIN_CAVE',
    fallbackLabel: 'Pain cave',
    supportsLight: false,
    preview: {
      bg: '#0c0707',
      accent: 'oklch(0.63 0.22 27)',
      surface: '#161010',
      text: '#f3e6e4',
    },
  },
  {
    slug: 'maillot-jaune',
    labelKey: 'SETTINGS.THEME_PACK_MAILLOT_JAUNE',
    fallbackLabel: 'Maillot jaune',
    supportsLight: true,
    preview: {
      bg: '#111111',
      accent: '#ffd400',
      surface: '#1a1a1a',
      text: '#fbf7ea',
    },
    previewLight: { bg: '#fffbe8', accent: '#f2c200', surface: '#fff5cc', text: '#1a1702' },
  },
  {
    slug: 'fluo-90s',
    labelKey: 'SETTINGS.THEME_PACK_FLUO_90S',
    fallbackLabel: 'Fluo 90s',
    supportsLight: true,
    preview: {
      bg: '#0b0b14',
      accent: 'linear-gradient(115deg, #d4ff00 0 40%, #ff2e93 40% 70%, #00d1c1 70%)',
      surface: '#15152a',
      text: '#f4f4ff',
    },
    previewLight: {
      bg: '#fbfbf2',
      accent: 'linear-gradient(115deg, #d4ff00 0 40%, #ff2e93 40% 70%, #00d1c1 70%)',
      surface: '#ffffff',
      text: '#0b0b14',
    },
  },
  {
    slug: 'carbo-loading',
    labelKey: 'SETTINGS.THEME_PACK_CARBO_LOADING',
    fallbackLabel: 'Carbo loading',
    supportsLight: true,
    preview: {
      bg: '#17100c',
      accent: '#e8553a',
      surface: '#211812',
      text: '#f6ead8',
    },
    previewLight: { bg: '#fbf5ea', accent: '#c83a24', surface: '#fffcf6', text: '#2a1810' },
  },
  {
    slug: 'recovery',
    labelKey: 'SETTINGS.THEME_PACK_RECOVERY',
    fallbackLabel: 'Recovery day',
    supportsLight: true,
    preview: {
      bg: '#15131c',
      accent: 'oklch(0.8 0.1 300)',
      surface: '#1d1a27',
      text: '#eeeaf7',
    },
    previewLight: {
      bg: '#f6f3fb',
      accent: 'oklch(0.7 0.13 300)',
      surface: '#ffffff',
      text: '#231d33',
    },
  },
  {
    slug: 'open-water',
    labelKey: 'SETTINGS.THEME_PACK_OPEN_WATER',
    fallbackLabel: 'Open water',
    supportsLight: false,
    preview: {
      bg: '#031420',
      accent: '#ff6a13',
      surface: '#07202f',
      text: '#e4f6fb',
    },
  },
  {
    slug: 'flandrien',
    labelKey: 'SETTINGS.THEME_PACK_FLANDRIEN',
    fallbackLabel: 'Flandrien',
    supportsLight: true,
    preview: {
      bg: '#121110',
      accent: 'linear-gradient(90deg, #1a1a1a 0 33%, #fdda24 33% 66%, #ef3340 66%)',
      surface: '#1c1a17',
      text: '#efe9da',
    },
    previewLight: {
      bg: '#e9e7e1',
      accent: 'linear-gradient(90deg, #1a1a1a 0 33%, #fdda24 33% 66%, #ef3340 66%)',
      surface: '#f6f5f1',
      text: '#1b1914',
    },
  },
];

const SCHEME_STORAGE_KEY = 'theme';
const PACK_STORAGE_KEY = 'theme-pack';
const CUSTOM_TOKENS_STORAGE_KEY = 'theme-custom-tokens';
const CUSTOM_STYLE_ELEMENT_ID = 'koval-custom-theme';

/** The swatch of a pack as it looks in the given scheme (dark-only packs stay dark). */
export function packPreview(pack: ThemePackMeta, scheme: ColorScheme | null): ThemePackPreview {
  return (scheme === 'light' && pack.previewLight) || pack.preview;
}

/** True when the pack ships a light palette (custom and unknown packs are assumed to). */
export function packSupportsLight(pack: ThemePack): boolean {
  return THEME_PACKS.find((p) => p.slug === pack)?.supportsLight ?? true;
}

/**
 * The scheme actually rendered: the chosen mode (system → OS preference), except that
 * dark-only packs always render dark — otherwise their dark surfaces would mix with the
 * default light tokens.
 */
export function resolveScheme(
  mode: ColorSchemeMode,
  pack: ThemePack,
  systemPrefersLight: boolean,
): ColorScheme {
  const wanted: ColorScheme = mode === 'system' ? (systemPrefersLight ? 'light' : 'dark') : mode;
  return wanted === 'light' && !packSupportsLight(pack) ? 'dark' : wanted;
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private modeSubject = new BehaviorSubject<ColorSchemeMode>(this.loadMode());
  private packSubject = new BehaviorSubject<ThemePack>(this.loadPack());

  mode$ = this.modeSubject.asObservable();
  pack$ = this.packSubject.asObservable();
  /** Resolved (system → dark/light) color scheme. */
  scheme$ = combineLatest([this.mode$, this.pack$]).pipe(map(() => this.resolved()));
  /** The scheme asked for, before a dark-only pack forces dark: what other packs would look like. */
  wantedScheme$ = this.mode$.pipe(
    map((mode) => resolveScheme(mode, 'default', this.systemIsLight())),
  );
  /** Whether the current pack can render light; dark-only packs ignore the light setting. */
  packSupportsLight$ = this.pack$.pipe(map((pack) => packSupportsLight(pack)));
  /** Back-compat alias — same as `scheme$`. */
  theme$ = this.scheme$;

  private mediaQuery: MediaQueryList | null =
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: light)')
      : null;

  constructor() {
    this.apply();
    this.mediaQuery?.addEventListener('change', () => {
      if (this.modeSubject.value === 'system') {
        this.apply();
        this.modeSubject.next('system'); // re-emit
      }
    });
    // Restore any custom-pack tokens that were saved in a previous session.
    const customTokens = this.loadCustomTokens();
    if (customTokens) this.injectCustomTokens(customTokens);
  }

  // ── Color scheme (dark / light / system) ────────────────────
  setMode(mode: ColorSchemeMode): void {
    this.modeSubject.next(mode);
    localStorage.setItem(SCHEME_STORAGE_KEY, mode);
    this.apply();
  }

  /** Legacy quick-toggle between dark / light. */
  toggle(): void {
    this.setMode(this.resolved() === 'dark' ? 'light' : 'dark');
  }

  // ── Named theme pack ────────────────────────────────────────
  setPack(pack: ThemePack): void {
    this.packSubject.next(pack);
    localStorage.setItem(PACK_STORAGE_KEY, pack);
    this.apply();
  }

  /**
   * Apply a fully custom token map (e.g. AI-generated). Persists to
   * localStorage and switches the pack to 'custom'. Pass `null` to
   * clear and fall back to the previous built-in pack.
   *
   * Token names are bare (without the leading `--`). Values are raw
   * CSS — any valid value for a custom property.
   */
  applyCustomTokens(tokens: Record<string, string> | null): void {
    if (!tokens) {
      localStorage.removeItem(CUSTOM_TOKENS_STORAGE_KEY);
      this.removeCustomStyleElement();
      // If the user was on 'custom', drop back to default.
      if (this.packSubject.value === 'custom') this.setPack('default');
      return;
    }
    localStorage.setItem(CUSTOM_TOKENS_STORAGE_KEY, JSON.stringify(tokens));
    this.injectCustomTokens(tokens);
    this.setPack('custom');
  }

  getCustomTokens(): Record<string, string> | null {
    return this.loadCustomTokens();
  }

  // ── Internals ───────────────────────────────────────────────
  private resolved(): ColorScheme {
    return resolveScheme(this.modeSubject.value, this.packSubject.value, this.systemIsLight());
  }

  private systemIsLight(): boolean {
    return !!this.mediaQuery?.matches;
  }

  private apply(): void {
    const root = document.documentElement;
    root.setAttribute('data-theme', this.resolved());
    const pack = this.packSubject.value;
    if (pack === 'default') root.removeAttribute('data-theme-pack');
    else root.setAttribute('data-theme-pack', pack);
  }

  private injectCustomTokens(tokens: Record<string, string>): void {
    const css =
      ':root[data-theme-pack="custom"] {\n' +
      Object.entries(tokens)
        .map(([k, v]) => `  --${k.replace(/^--/, '')}: ${v};`)
        .join('\n') +
      '\n}';
    let el = document.getElementById(CUSTOM_STYLE_ELEMENT_ID) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement('style');
      el.id = CUSTOM_STYLE_ELEMENT_ID;
      document.head.appendChild(el);
    }
    el.textContent = css;
  }

  private removeCustomStyleElement(): void {
    document.getElementById(CUSTOM_STYLE_ELEMENT_ID)?.remove();
  }

  private loadMode(): ColorSchemeMode {
    const stored = localStorage.getItem(SCHEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
    return 'dark';
  }

  private loadPack(): ThemePack {
    const stored = localStorage.getItem(PACK_STORAGE_KEY);
    if (stored === 'custom' || THEME_PACKS.some((p) => p.slug === stored)) {
      return stored as ThemePack;
    }
    // Unknown or retired pack (e.g. the old retro/synthwave themes) → default.
    return 'default';
  }

  private loadCustomTokens(): Record<string, string> | null {
    const raw = localStorage.getItem(CUSTOM_TOKENS_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed ? (parsed as Record<string, string>) : null;
    } catch {
      return null;
    }
  }
}

// ── Backwards-compat aliases for old imports ─────────────────────
export type Theme = ColorScheme;
export type ThemeMode = ColorSchemeMode;
