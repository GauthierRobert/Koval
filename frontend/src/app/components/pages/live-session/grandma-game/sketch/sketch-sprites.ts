/**
 * Scenery drawings baked onto the sprite sheet and stamped with drawImage every frame: rich
 * drawings (double strokes, hatched shade, cast shadows) for the cost of a bitmap copy. Each
 * drawing comes from an SVG file in art/ and is baked per size level (×√2 steps, always
 * copied at its size or smaller) and per boil variant (three slightly different tracings).
 * Baking is spread over frames: past a few milliseconds in one frame, a drawing that already
 * exists at another size stands in until the next frame.
 *
 * The SVG files are imported as text (the `.svg` loader in angular.json): an import
 * attribute would not do, the worker bundle does not understand it.
 */
import bakery from './art/bakery.svg';
import bale from './art/bale.svg';
import balloon from './art/balloon.svg';
import boat from './art/boat.svg';
import bush from './art/bush.svg';
import cactus from './art/cactus.svg';
import cart from './art/cart.svg';
import castle from './art/castle.svg';
import cat from './art/cat.svg';
import chalet from './art/chalet.svg';
import church from './art/church.svg';
import cloud from './art/cloud.svg';
import espresso from './art/espresso.svg';
import cottage from './art/cottage.svg';
import cow from './art/cow.svg';
import cypress from './art/cypress.svg';
import fan from './art/fan.svg';
import flag from './art/flag.svg';
import flowers from './art/flowers.svg';
import house from './art/house.svg';
import lighthouse from './art/lighthouse.svg';
import marmot from './art/marmot.svg';
import milestone from './art/milestone.svg';
import oak from './art/oak.svg';
import palm from './art/palm.svg';
import peak from './art/peak.svg';
import pine from './art/pine.svg';
import pole from './art/pole.svg';
import poplar from './art/poplar.svg';
import rock from './art/rock.svg';
import sheep from './art/sheep.svg';
import skilift from './art/skilift.svg';
import sun from './art/sun.svg';
import tractor from './art/tractor.svg';
import tree from './art/tree.svg';
import tulips from './art/tulips.svg';
import umbrella from './art/umbrella.svg';
import villa from './art/villa.svg';
import vines from './art/vines.svg';
import windmill from './art/windmill.svg';
import { Art, paintArt, parseArt } from './sketch-art';
import { Atlas, Slot } from './sketch-atlas';
import { Ctx, INK, Pen, Surface } from './sketch-ink';

/** Every drawing of the sketch, by name: one SVG file each (see art/README.md). */
export const ART_FILES = {
  bakery,
  bale,
  balloon,
  boat,
  bush,
  cactus,
  cart,
  castle,
  cat,
  chalet,
  church,
  cloud,
  espresso,
  cottage,
  cow,
  cypress,
  fan,
  flag,
  flowers,
  house,
  lighthouse,
  marmot,
  milestone,
  oak,
  palm,
  peak,
  pine,
  pole,
  poplar,
  rock,
  sheep,
  skilift,
  sun,
  tractor,
  tree,
  tulips,
  umbrella,
  villa,
  vines,
  windmill,
};

export type SpriteKind = keyof typeof ART_FILES;

const KINDS = Object.keys(ART_FILES) as SpriteKind[];
const ART = Object.fromEntries(KINDS.map((k) => [k, parseArt(ART_FILES[k])])) as Record<
  SpriteKind,
  Art
>;
const KIND_INDEX = Object.fromEntries(KINDS.map((k, i) => [k, i])) as Record<SpriteKind, number>;

export const BOIL_VARIANTS = 3;
const BASE_PX = 10;
const STEP = Math.SQRT2;
/** Tallest level: 10 × √2^10 = 320 px. Nearer drawings are that one, enlarged. */
const LEVELS = 11;
const MIN_LEVELS = 7;
/** Baking time allowed in one frame before stand-ins are used, ms. */
const BAKE_BUDGET_MS = 3;
/** A copy is on average this much smaller than its level: lines are baked that much bolder. */
const MEAN_SHRINK = 1.19;

/** A drawing on the sheet and where to copy it, relative to its foot, px. */
export interface Stamp {
  slot: Slot;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function spriteHeightM(kind: SpriteKind): number {
  return ART[kind].heightM;
}

/** Where the wires hang on a pole: the crossbar ends, in units (from pole.svg). */
export const POLE_ARM = {
  x: Number(ART.pole.attrs['data-arm-x'] ?? 22),
  y: Number(ART.pole.attrs['data-arm-y'] ?? -90),
};

export class SpriteCache {
  private spentMs = 0;
  private levels = LEVELS;

  constructor(
    private readonly atlas: Atlas,
    private readonly dpr: number,
  ) {}

  get sheet(): Surface {
    return this.atlas.canvas;
  }

  /** Call once per frame: the baking allowance starts again. */
  beginFrame(): void {
    this.atlas.beginFrame();
    this.spentMs = 0;
  }

  /** Drop the tallest size level: near drawings are enlarged from the one below. */
  coarser(): void {
    this.levels = Math.max(MIN_LEVELS, this.levels - 1);
  }

  /** The stamp for `kind` drawn `px` tall, in boil `variant`. Null when too small to see. */
  get(kind: SpriteKind, px: number, variant: number, color = INK): Stamp | null {
    if (px < 4) return null;
    const wanted = Math.min(
      this.levels - 1,
      Math.max(0, Math.ceil(Math.log(px / BASE_PX) / Math.log(STEP))),
    );
    const key = (level: number) => `s|${kind}|${level}|${variant}|${color}`;
    let slot = this.atlas.get(key(wanted));
    if (!slot && (!this.atlas.open || this.spentMs > BAKE_BUDGET_MS)) {
      // Not a baking frame, or over its allowance: the nearest size already baked stands in.
      for (let off = 1; off < LEVELS && !slot; off++)
        slot = this.atlas.get(key(wanted - off)) ?? this.atlas.get(key(wanted + off));
    }
    slot ??= this.bake(key(wanted), kind, BASE_PX * STEP ** wanted, variant, color) ?? undefined;
    if (!slot) return null;
    const [l, t, r, b] = ART[kind].box;
    const k = px / 100;
    return { slot, x: l * k, y: t * k, w: (r - l) * k, h: (b - t) * k };
  }

  /** Copies a stamp with its foot at (x, y). */
  stamp(ctx: Ctx, st: Stamp, x: number, y: number): void {
    const s = st.slot;
    ctx.drawImage(this.atlas.canvas, s.x, s.y, s.w, s.h, x + st.x, y + st.y, st.w, st.h);
  }

  private bake(key: string, kind: SpriteKind, px: number, variant: number, color: string) {
    const started = performance.now();
    const art = ART[kind];
    const [l, t, r, b] = art.box;
    const k = (px / 100) * this.dpr;
    const w = Math.max(1, Math.ceil((r - l) * k));
    const h = Math.max(1, Math.ceil((b - t) * k));
    const slot = this.atlas.add(key, w, h, (ctx) => {
      ctx.transform(k, 0, 0, k, -l * k, -t * k);
      // Ink width in px at this size, expressed in units: near drawings get bolder lines.
      const lwPx = Math.min(3, Math.max(0.8, px / MEAN_SHRINK / 42)) * MEAN_SHRINK;
      const pen = new Pen(ctx, KIND_INDEX[kind] * 7919 + variant * 104729 + 17);
      paintArt(pen, art, lwPx / (px / 100), color);
    });
    this.spentMs += performance.now() - started;
    return slot;
  }
}
