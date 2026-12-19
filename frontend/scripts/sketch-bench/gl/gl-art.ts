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
import { treeArt } from './gl-trees';
import { BakeCache, fromPng, hashOf, toPng } from './gl-cache';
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

/**
 * The drawing as flat shapes: a filled shape loses the pen line it inherited from the root
 * (the style pass outlines it), a bare line keeps its ink, and nothing is hatched.
 */
function flatten(source: string, color: string, ppu: number): string {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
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
  ];
  // What the sheet is made of: the drawings, the colour, and the code that lays them out.
  const hash = hashOf(
    String(BAKE_VERSION),
    String(PAGE),
    color,
    flatten.toString(),
    pxPerUnit.toString(),
    pack.toString(),
    ...sources.map((s) => `${s.kind}\n${s.source}`),
  );
  const name = `scenery:${season}`;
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
    parsed.map((p) => decode(flatten(p.source, color, pxPerUnit(p.heightM)))),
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
} {
  const px = 96;
  const kinds: ('grass' | 'tall' | 'stones')[] = [
    'grass',
    'grass',
    'grass',
    'grass',
    'tall',
    'tall',
    'stones',
    'stones',
  ];
  const canvas = document.createElement('canvas');
  canvas.width = px * kinds.length;
  canvas.height = px;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#000';
  ctx.lineCap = 'round';
  const out = { canvas, grass: [] as ArtCell[], tall: [] as ArtCell[], stones: [] as ArtCell[] };
  kinds.forEach((kind, n) => {
    const r = rand(n * 31 + 7);
    const ox = n * px + px / 2;
    const base = px - 4;
    ctx.lineWidth = kind === 'tall' ? 3.4 : 4.2;
    ctx.beginPath();
    if (kind === 'stones') {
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
    out[kind].push(cell);
  });
  return out;
}
