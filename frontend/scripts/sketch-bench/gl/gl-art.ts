/**
 * The drawings of the WebGL prototype, on two sheets made once before the ride:
 * - scenery: each SVG of art/ drawn by the browser as clean flat shapes, without the outlines
 *   in ink (the style pass draws every outline, at one weight, on everything); colour lines
 *   drawn on purpose (the shade strokes of a crown, a swing's ropes) are kept;
 * - riders: the existing `paintRider`, every pedal position of both riders.
 *
 * Page only: it decodes SVG through an <img>, which a worker cannot do. A real renderer would
 * ship these sheets as images made at build time, so nothing is baked on the device at all.
 */
import {
  ART_FILES,
  SpriteKind,
} from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-sprites';
import {
  Season,
  bakeColour,
} from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-seasons';
import { MIRRORED, treeArt } from './gl-trees';
import { ANCIENT, wonderArt } from './gl-wonders';
import { BakeCache, fromPng, hashOf, toPng } from './gl-cache';
import type { BirdCells } from './gl-flocks';
import {
  CastShadow,
  paintRider,
} from '../../../src/app/components/pages/live-session/grandma-game/sketch/sketch-rider-art';

const INK = '#2a2622';
/** One page of the scenery sheet (a layer of a texture array). */
const PAGE = 4096;
const PAD = 4;

/**
 * Pixels per drawing unit (100 units = the drawing's height), by how big the drawing gets on
 * screen: a cow or a stone never more than a third of the screen, a tree by the road up to
 * its whole height, so trees are baked finest; mountains and far landmarks only stand far.
 */
function pxPerUnit(heightM: number): number {
  if (heightM > 40) return 2.6;
  return Math.max(2.2, Math.min(5, 1.2 + 0.32 * heightM));
}

export interface ArtCell {
  /** The page of the sheet it is on. */
  page: number;
  /** Where it sits on its page, 0..1 (v from the top). */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Its box in drawing units around the foot (y down), and the metres of 100 units. */
  box: [number, number, number, number];
  heightM: number;
}

/** A page of a sheet: drawn on a canvas, or read back from the cache. */
export type Page = HTMLCanvasElement | ImageBitmap;

export interface Sheet {
  /** The pages, all of one size: the layers of one texture array. */
  pages: Page[];
  cells: Map<string, ArtCell>;
  /** True when the pages came from the cache, not baked now. */
  cached?: boolean;
  /** Stores the pages once they are encoded (a bake not cached yet): runs after the ride starts. */
  store?: () => Promise<boolean>;
}

function viewBox(svg: Document): [number, number, number, number] {
  const vb = (svg.documentElement.getAttribute('viewBox') ?? '0 -100 100 100')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return [vb[0], vb[1], vb[2], vb[3]];
}

/** Has this element, or a group around it, a fill? (the root's attributes do not count) */
function inherited(el: Element, attr: string): string | null {
  for (let e: Element | null = el; e && e.tagName !== 'svg'; e = e.parentElement) {
    const v = e.getAttribute(attr);
    if (v !== null) return v;
  }
  return null;
}

/** Is this colour a green (a leaf shade), not a brown or grey? */
function greenish(hex: string | null): boolean {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '');
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  // (olive grass ticks too, #8f9a4e, and dry straw ones, #b39a52)
  return (g > r + 4 && g >= b) || (r > g && g > 0x80 && b < g * 0.6);
}

/** A pale greyish line (a cloud's shading strokes): no pencil in a painted drawing. */
function pale(hex: string | null): boolean {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '');
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  const hi = Math.max(r, g, b);
  const lo = Math.min(r, g, b);
  return hi > 0x80 && hi - lo < 0x30;
}

/**
 * The drawing as flat shapes: a filled shape loses the pen line it inherited from the root
 * (the style pass outlines it), a bare line keeps its ink, and nothing is hatched. `painted`
 * (the anime preview) also leaves out the bare strokes drawn in a leaf green, the hatching
 * and leaf marks of the crowns: a painted crown is shaded by its colours alone.
 */
function flatten(
  source: string,
  color: string,
  ppu: number,
  painted = false,
  castsOwn = false,
): string {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  if (painted) {
    // The trees' crowns cast their own shadows on the land (gl-solids castCanopies).
    if (castsOwn)
      for (const el of Array.from(root.querySelectorAll('[data-role="shadow"]'))) el.remove();
    for (const el of Array.from(root.querySelectorAll('line, polyline, path'))) {
      const fill = inherited(el, 'fill');
      const filled = fill !== null && fill !== 'none';
      if (!filled && (greenish(el.getAttribute('stroke')) || pale(el.getAttribute('stroke'))))
        el.remove();
    }
    // A soft heap (cloud, bush) is one painted mass: its puffs lose their outlines.
    for (const g of Array.from(root.querySelectorAll('[data-role="blob"]'))) {
      g.setAttribute('stroke', 'none');
      for (const el of Array.from(g.querySelectorAll('*'))) el.setAttribute('stroke', 'none');
    }
  }
  root.setAttribute('color', color);
  root.setAttribute('stroke', 'none');
  for (const el of Array.from(root.querySelectorAll('*'))) {
    if (el.tagName === 'g' || el.tagName === 'title' || el.tagName === 'desc') continue;
    if (el.getAttribute('stroke') !== null) continue;
    const fill = inherited(el, 'fill');
    const filled = fill !== null && fill !== 'none';
    if (!filled && el.tagName !== 'text') el.setAttribute('stroke', INK);
  }
  const [x, y, w, h] = viewBox(doc);
  root.setAttribute('width', String(Math.ceil(w * ppu)));
  root.setAttribute('height', String(Math.ceil(h * ppu)));
  root.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  return new XMLSerializer().serializeToString(doc);
}

async function decode(svg: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return img;
}

/** Shelf packing, tallest first, onto as many pages as it takes. */
function pack(sizes: { key: string; w: number; h: number }[]): {
  at: Map<string, { page: number; x: number; y: number }>;
  pages: number;
} {
  const order = [...sizes].sort((a, b) => b.h - a.h);
  const at = new Map<string, { page: number; x: number; y: number }>();
  let page = 0;
  let x = PAD;
  let y = PAD;
  let shelf = 0;
  for (const s of order) {
    if (x + s.w + PAD > PAGE) {
      x = PAD;
      y += shelf + PAD;
      shelf = 0;
    }
    if (y + s.h + PAD > PAGE) {
      page++;
      x = PAD;
      y = PAD;
      shelf = 0;
    }
    at.set(s.key, { page, x, y });
    x += s.w + PAD;
    shelf = Math.max(shelf, s.h);
  }
  return { at, pages: page + 1 };
}

/** Bumped by hand when the baking changes in a way the hashed code does not show. */
const BAKE_VERSION = 1;

/**
 * Every scenery drawing, flat, on one sheet: read from `cache` when it holds the sheet of the
 * same drawings made by the same code, else baked (and `store` puts it in the cache).
 */
export async function bakeScenery(
  color = '#c0504d',
  season: Season = 'summer',
  cache: BakeCache | null = null,
  painted = false,
): Promise<Sheet> {
  const kinds = Object.keys(ART_FILES) as SpriteKind[];
  // The hand-drawn files, then the trees drawn from seeds (gl-trees).
  const sources = [
    ...kinds.map((kind) => {
      // The season turns the leaves of the hand-drawn plants as the game does.
      const turn = bakeColour(kind, null, season);
      const source = turn ? ART_FILES[kind].replace(/#[0-9a-f]{6}\b/gi, turn) : ART_FILES[kind];
      return { kind: kind as string, source };
    }),
    ...treeArt(season).map((t) => ({ kind: t.key, source: t.svg })),
    ...wonderArt().map((t) => ({ kind: t.key, source: t.svg })),
  ];
  // What the sheet is made of: the drawings, the colour, and the code that lays them out.
  const hash = hashOf(
    String(BAKE_VERSION),
    String(PAGE),
    color,
    String(painted),
    greenish.toString(),
    flatten.toString(),
    pxPerUnit.toString(),
    pack.toString(),
    ...sources.map((s) => `${s.kind}\n${s.source}`),
  );
  const name = `scenery:${season}${painted ? ':painted' : ''}`;
  const found = await cache?.get(name, hash);
  if (found) {
    try {
      const pages = await Promise.all(found.blobs.map(fromPng));
      const cells = new Map(found.meta as [string, ArtCell][]);
      console.log(`scenery sheet: ${pages.length} pages from the cache`);
      return { pages, cells, cached: true };
    } catch {
      // A damaged entry: bake again (and replace it).
    }
  }
  const parsed = sources.map(({ kind, source }) => {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    const heightM = Number(doc.documentElement.getAttribute('data-height-m') ?? 10);
    const box = viewBox(doc);
    return { kind, source, heightM, box };
  });
  const images = await Promise.all(
    parsed.map((p) =>
      decode(
        flatten(
          p.source,
          color,
          pxPerUnit(p.heightM),
          painted,
          MIRRORED.has(p.kind) || p.kind.startsWith('t-') || p.kind === ANCIENT,
        ),
      ),
    ),
  );
  const sizes = parsed.map((p, i) => ({ key: p.kind, w: images[i].width, h: images[i].height }));
  const { at, pages: count } = pack(sizes);
  console.log(`scenery sheet: ${count} pages of ${PAGE} px`);
  const pages = Array.from({ length: count }, () => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE;
    canvas.height = PAGE;
    return canvas;
  });
  const cells = new Map<string, ArtCell>();
  parsed.forEach((p, i) => {
    const pos = at.get(p.kind)!;
    const img = images[i];
    pages[pos.page].getContext('2d')!.drawImage(img, pos.x, pos.y);
    const [x, y, w, h] = p.box;
    cells.set(p.kind, {
      page: pos.page,
      u0: pos.x / PAGE,
      v0: pos.y / PAGE,
      u1: (pos.x + img.width) / PAGE,
      v1: (pos.y + img.height) / PAGE,
      box: [x, y, x + w, y + h],
      heightM: p.heightM,
    });
  });
  const store = async () => {
    if (!cache) return false;
    const blobs = await Promise.all(pages.map(toPng));
    return cache.put(name, { hash, meta: [...cells], blobs });
  };
  return { pages, cells, cached: false, store };
}

/** What a baked rider covers, centimetres (as sketch-riders' BOX). */
const RIDER_BOX: [number, number, number, number] = [-48, -186, 62, 14];
export const RIDER_PHASES = 16;
const RIDER_PX_PER_CM = 2.4;
/** Pedal positions per row of the riders' sheet. */
const RIDER_ROW = 8;

/** Every pedal position of both riders, as the game draws them, `riderKey(grandma, phase)`. */
export function bakeRiders(shadow: CastShadow): Sheet {
  const [l, t, r, b] = RIDER_BOX;
  const cw = Math.ceil((r - l) * RIDER_PX_PER_CM) + PAD * 2;
  const ch = Math.ceil((b - t) * RIDER_PX_PER_CM) + PAD * 2;
  const canvas = document.createElement('canvas');
  const rows = RIDER_PHASES / RIDER_ROW;
  canvas.width = cw * RIDER_ROW;
  canvas.height = ch * 2 * rows;
  const ctx = canvas.getContext('2d')!;
  const cells = new Map<string, ArtCell>();
  for (const grandma of [false, true])
    for (let phase = 0; phase < RIDER_PHASES; phase++) {
      const ox = (phase % RIDER_ROW) * cw;
      const oy = ((grandma ? rows : 0) + Math.floor(phase / RIDER_ROW)) * ch;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, cw, ch);
      ctx.clip();
      ctx.translate(ox + PAD - l * RIDER_PX_PER_CM, oy + PAD - t * RIDER_PX_PER_CM);
      ctx.scale(RIDER_PX_PER_CM, RIDER_PX_PER_CM);
      paintRider(
        ctx,
        RIDER_PX_PER_CM,
        grandma,
        (phase / RIDER_PHASES) * Math.PI * 2,
        0,
        0,
        'seated',
        shadow,
      );
      ctx.restore();
      cells.set(riderKey(grandma, phase), {
        page: 0,
        u0: (ox + PAD) / canvas.width,
        v0: (oy + PAD) / canvas.height,
        u1: (ox + cw - PAD) / canvas.width,
        v1: (oy + ch - PAD) / canvas.height,
        // In "units" of 1 cm, 100 of them a metre.
        box: [l, t, r, b],
        heightM: 1,
      });
    }
  return { pages: [canvas], cells };
}

export function riderKey(grandma: boolean, phase: number): string {
  return `${grandma ? 'g' : 'r'}${phase}`;
}

/** Seeded 0..1 noise for the tufts' strokes. */
function rand(seed: number): () => number {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/**
 * Pencil tufts on one small sheet, ink on nothing: a few grass ticks, tall grass, pebbles.
 * The ink pass lays them in the ink layer, so they take the hand's wander like every line.
 * Each is 100 units square, its foot at the bottom middle, 100 units = 1 m (scaled per card).
 */
export function bakeTufts(): {
  canvas: HTMLCanvasElement;
  grass: ArtCell[];
  tall: ArtCell[];
  stones: ArtCell[];
  birds: BirdCells;
} {
  const px = 96;
  const kinds: ('grass' | 'tall' | 'stones' | keyof BirdCells)[] = [
    'grass',
    'grass',
    'grass',
    'grass',
    'tall',
    'tall',
    'stones',
    'stones',
    'sit',
    'peck',
    'up',
    'down',
  ];
  const canvas = document.createElement('canvas');
  canvas.width = px * kinds.length;
  canvas.height = px;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#000';
  ctx.lineCap = 'round';
  const out = { canvas, grass: [] as ArtCell[], tall: [] as ArtCell[], stones: [] as ArtCell[] };
  const birds: Partial<BirdCells> = {};
  kinds.forEach((kind, n) => {
    const r = rand(n * 31 + 7);
    const ox = n * px + px / 2;
    const base = px - 4;
    ctx.lineWidth = kind === 'tall' ? 3.4 : 4.2;
    ctx.beginPath();
    if (kind === 'sit' || kind === 'peck') {
      // A crow in profile, filled dark: body, tail, head up (or down to the ground).
      ctx.ellipse(ox - 2, base - 22, 22, 14, -0.12, 0, Math.PI * 2);
      ctx.moveTo(ox - 20, base - 24);
      ctx.lineTo(ox - 40, base - 16);
      ctx.lineTo(ox - 36, base - 26);
      const [hx, hy] = kind === 'peck' ? [ox + 24, base - 10] : [ox + 20, base - 38];
      ctx.moveTo(hx + 9, hy);
      ctx.arc(hx, hy, 9, 0, Math.PI * 2);
      ctx.moveTo(hx + 8, hy - 2);
      ctx.lineTo(hx + 18, hy + (kind === 'peck' ? 6 : 1));
      ctx.lineTo(hx + 7, hy + 4);
      ctx.fill();
      ctx.moveTo(ox - 4, base - 9);
      ctx.lineTo(ox - 6, base);
      ctx.moveTo(ox + 6, base - 9);
      ctx.lineTo(ox + 5, base);
    } else if (kind === 'up' || kind === 'down') {
      // In flight, seen from behind: wings raised (a deep V) or swept down (a shallow arch).
      const tip = kind === 'up' ? -34 : -4;
      const mid = kind === 'up' ? -10 : -26;
      const y = base - 40;
      ctx.lineWidth = 6;
      ctx.moveTo(ox - 44, y + tip);
      ctx.quadraticCurveTo(ox - 22, y + mid, ox, y);
      ctx.quadraticCurveTo(ox + 22, y + mid, ox + 44, y + tip);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(ox, y + 1, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
    } else if (kind === 'stones') {
      for (let i = 0; i < 3; i++) {
        const x = ox + (r() - 0.5) * px * 0.6;
        const w = px * (0.1 + r() * 0.12);
        const h = w * (0.55 + r() * 0.3);
        ctx.moveTo(x - w, base);
        ctx.quadraticCurveTo(x - w * 0.9, base - h, x, base - h);
        ctx.quadraticCurveTo(x + w * 0.9, base - h, x + w, base);
      }
    } else {
      const blades = kind === 'tall' ? 6 : 3 + Math.floor(r() * 2);
      for (let i = 0; i < blades; i++) {
        const x = ox + (r() - 0.5) * px * 0.35;
        const lean = (r() - 0.5) * px * (kind === 'tall' ? 0.5 : 0.4);
        const h = px * (kind === 'tall' ? 0.6 + r() * 0.3 : 0.45 + r() * 0.4);
        ctx.moveTo(x, base);
        ctx.quadraticCurveTo(x + lean * 0.3, base - h * 0.6, x + lean, base - h);
      }
    }
    ctx.stroke();
    const cell: ArtCell = {
      page: 0,
      u0: (n * px) / canvas.width,
      v0: 0,
      u1: ((n + 1) * px) / canvas.width,
      v1: 1,
      box: [-50, -100, 50, 0],
      heightM: 1,
    };
    if (kind === 'grass' || kind === 'tall' || kind === 'stones') out[kind].push(cell);
    else birds[kind] = cell;
  });
  return { ...out, birds: birds as BirdCells };
}
