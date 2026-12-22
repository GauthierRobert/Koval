/**
 * The season of the ride, and the colours it gives the land: the greens of spring are fresh
 * and yellowish, those of autumn turn gold and rust here and there; summer is the world as
 * the looks paint it. Only colours change (and a few leaves or petals in the air), so a
 * season costs nothing on a frame: the land's colours are worked out once per look, the
 * trees' when they are baked. Also the warm glow of lit windows at dusk. Pure: no canvas.
 */
import type { Light } from './sketch-looks';
import type { SpriteKind } from './sketch-sprites';

export type Season = 'spring' | 'summer' | 'autumn';
export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn'];

/**
 * The season of a date, in the northern half of the world: spring from March to May,
 * autumn from September to November. Winter keeps the summer's colours (the snow regions
 * already have theirs).
 */
export function seasonOf(date: Date): Season {
  const m = date.getMonth();
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 8 && m <= 10) return 'autumn';
  return 'summer';
}

/** Drawings whose leaves change colour with the season. */
const FOLIAGE = new Set<SpriteKind>([
  'tree',
  'oak',
  'birch',
  'poplar',
  'willow',
  'bush',
  'hedge',
  'apple',
  'cherry',
  'fern',
]);

/** Drawings with windows that glow when the lamps are lit. */
const WINDOWED = new Set<SpriteKind>([
  'house',
  'cottage',
  'chalet',
  'church',
  'villa',
  'bakery',
  'windmill',
  'camper',
]);

/** The panes of the drawings (the sky in them), and their bright corners. */
const PANES = new Set([
  '#9cc4d8',
  '#8fb4cf',
  '#8fbdd0',
  '#a6c3ce',
  '#cfe3ea',
  '#6f9cab',
  '#a9c8d6',
  '#86adbf',
]);
const PANE_LIGHTS = new Set(['#d9ebf2', '#d6e9f0', '#eaf4f6', '#d6e7ee']);
const LAMP = '#f2b54a';
const LAMP_BRIGHT = '#ffe7a3';

/**
 * How to change the colours of a drawing of `kind` as it is baked, or null to leave them.
 * Colours other than `#rrggbb` pass unchanged.
 */
export function bakeColour(
  kind: SpriteKind,
  light: Light | null,
  season: Season,
): ((color: string) => string) | null {
  const lamps = !!light?.lamps && WINDOWED.has(kind);
  const leaves = season !== 'summer' && FOLIAGE.has(kind);
  if (!lamps && !leaves) return null;
  // Each kind of tree takes its own autumn colour: gold, orange or red.
  const turn = [...kind].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % AUTUMN_CROWNS.length;
  return (color) => {
    const c = color.toLowerCase();
    if (lamps) {
      if (PANES.has(c)) return LAMP;
      if (PANE_LIGHTS.has(c)) return LAMP_BRIGHT;
    }
    if (!leaves) return color;
    return season === 'autumn' ? crownColour(c, AUTUMN_CROWNS[turn]) : seasonColour(c, season);
  };
}

/** The hues trees turn to in autumn, degrees: gold, orange, red-brown. */
const AUTUMN_CROWNS = [44, 28, 14];

/** A green of a tree's crown turned toward `hue`, most of the way: a tree turns as a whole. */
function crownColour(color: string, hue: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const [h, s, l] = toHsl(color);
  if (h < 55 || h > 170 || s < 0.1) return color;
  return toHex(h + (hue - h) * 0.82, Math.min(1, s * 1.15 + 0.1), Math.min(0.85, l + 0.03));
}

/**
 * A colour of the land in `season`. Only greens change: in spring they are brighter and
 * yellower; in autumn, by `salt`, some turn gold, some rust, some stay a warmer green.
 */
export function seasonColour(color: string, season: Season, salt = 0): string {
  if (season === 'summer' || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  const [h, s, l] = toHsl(color);
  // Greens, from yellow-green to blue-green, with some colour in them.
  if (h < 55 || h > 170 || s < 0.1) return color;
  if (season === 'spring')
    return toHex(h + (92 - h) * 0.45, Math.min(1, s * 1.18 + 0.04), Math.min(0.9, l + 0.04));
  // Gold, rust, or a green only warmed: a field in three keeps most of its green.
  const turn = salt % 3;
  if (turn === 0) return toHex(h + (46 - h) * 0.55, Math.min(1, s * 1.06 + 0.04), l + 0.02);
  if (turn === 1) return toHex(h + (26 - h) * 0.42, Math.min(1, s * 1.04 + 0.03), l);
  return toHex(h + (72 - h) * 0.3, s * 0.95, l);
}

function toHsl(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h, s, l];
}

function toHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(f(n) * 255)));
  return `#${((c(0) << 16) | (c(8) << 8) | c(4)).toString(16).padStart(6, '0')}`;
}
