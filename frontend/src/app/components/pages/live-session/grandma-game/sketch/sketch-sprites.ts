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
import ball from './art/ball.svg';
import banana from './art/banana.svg';
import bench from './art/bench.svg';
import bale from './art/bale.svg';
import balloon from './art/balloon.svg';
import boat from './art/boat.svg';
import bush from './art/bush.svg';
import cactus from './art/cactus.svg';
import camper from './art/camper.svg';
import cart from './art/cart.svg';
import castle from './art/castle.svg';
import cat from './art/cat.svg';
import chalet from './art/chalet.svg';
import church from './art/church.svg';
import cloud from './art/cloud.svg';
import coral from './art/coral.svg';
import coralarch from './art/coralarch.svg';
import cottage from './art/cottage.svg';
import cow from './art/cow.svg';
import cumulus from './art/cumulus.svg';
import cypress from './art/cypress.svg';
import fan from './art/fan.svg';
import fedora from './art/fedora.svg';
import fern from './art/fern.svg';
import fin from './art/fin.svg';
import flag from './art/flag.svg';
import floatisle from './art/floatisle.svg';
import flowers from './art/flowers.svg';
import hobbithole from './art/hobbithole.svg';
import house from './art/house.svg';
import icearch from './art/icearch.svg';
import iceberg from './art/iceberg.svg';
import igloo from './art/igloo.svg';
import jellyfish from './art/jellyfish.svg';
import kapok from './art/kapok.svg';
import kelp from './art/kelp.svg';
import lighthouse from './art/lighthouse.svg';
import mailbox from './art/mailbox.svg';
import marmot from './art/marmot.svg';
import milestone from './art/milestone.svg';
import monolith from './art/monolith.svg';
import oak from './art/oak.svg';
import palm from './art/palm.svg';
import peak from './art/peak.svg';
import penguin from './art/penguin.svg';
import pine from './art/pine.svg';
import pole from './art/pole.svg';
import poplar from './art/poplar.svg';
import rainbow from './art/rainbow.svg';
import rock from './art/rock.svg';
import ruin from './art/ruin.svg';
import serac from './art/serac.svg';
import sheep from './art/sheep.svg';
import shipwreck from './art/shipwreck.svg';
import shoes from './art/shoes.svg';
import skilift from './art/skilift.svg';
import skycastle from './art/skycastle.svg';
import snowman from './art/snowman.svg';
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
import type { Light } from './sketch-looks';

/** Every drawing of the sketch, by name: one SVG file each (see art/README.md). */
export const ART_FILES = {
  bakery,
  bale,
  ball,
  banana,
  bench,
  balloon,
  boat,
  bush,
  cactus,
  camper,
  cart,
  castle,
  cat,
  chalet,
  church,
  cloud,
  coral,
  coralarch,
  cottage,
  cow,
  cumulus,
  cypress,
  fan,
  fedora,
  fern,
  fin,
  flag,
  floatisle,
  flowers,
  hobbithole,
  house,
  icearch,
  iceberg,
  igloo,
  jellyfish,
  kapok,
  kelp,
  lighthouse,
  mailbox,
  marmot,
  milestone,
  monolith,
  oak,
  palm,
  peak,
  penguin,
  pine,
  pole,
  poplar,
  rainbow,
  rock,
  ruin,
  serac,
  sheep,
  shipwreck,
  shoes,
  skilift,
  skycastle,
  snowman,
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
/**
 * Tallest level: 10 × √2^12 = 640 px. Nearer drawings are that one, enlarged: only a tree
 * passing right by the camera, for an instant.
 */
const LEVELS = 13;
const MIN_LEVELS = 7;
/** Baking time allowed in one frame before stand-ins are used, ms. */
const BAKE_BUDGET_MS = 3;
/** Share of the way to the smaller level past which that level is laid over the drawing. */
const BLEND_FROM = 0.55;
/** A copy is on average this much smaller than its level: lines are baked that much bolder. */
const MEAN_SHRINK = 1.19;

/** A drawing on the sheet and where to copy it, relative to its foot, px. */
export interface Stamp {
  slot: Slot;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The next smaller level, laid over at `overAlpha` near the change of level. */
  over?: Slot;
  overAlpha?: number;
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
  private light: Light | null = null;

  constructor(
    private readonly atlas: Atlas,
    private readonly dpr: number,
  ) {}

  get sheet(): Surface {
    return this.atlas.canvas;
  }

  /** The light drawings are baked in (the renderer wipes the sheet when it changes). */
  setLight(light: Light): void {
    this.light = light;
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

  /**
   * The stamp for `kind` drawn `px` tall, in boil `variant`. Null when too small to see.
   *
   * A drawing is copied from the smallest level at least its size. Lines and shading are
   * baked for that level, so passing from one level to the next would change the drawing at
   * once: near the change the next level is laid over it, more and more, and the change
   * happens where the two look the same. The level a growing drawing needs next is baked
   * ahead of time, so it is never missing when the drawing gets there.
   */
  get(kind: SpriteKind, px: number, variant: number, color = INK): Stamp | null {
    if (px < 4) return null;
    const exact = Math.log(px / BASE_PX) / Math.log(STEP);
    const wanted = Math.min(this.levels - 1, Math.max(0, Math.ceil(exact)));
    const key = (level: number) => `s|${kind}|${level}|${variant}|${color}`;
    let slot = this.atlas.get(key(wanted));
    if (!slot && !this.canBake()) slot = this.standIn(kind, wanted, variant, color);
    slot ??= this.bake(key(wanted), kind, wanted, variant, color) ?? undefined;
    // The sheet is full until the next frame: whatever is already on it stands in.
    slot ??= this.standIn(kind, wanted, variant, color);
    if (!slot) return null;
    // Growing past half way to the next level: bake it now, while there is time.
    const next = wanted + 1;
    if (exact > wanted - 0.5 && next < this.levels && !this.atlas.get(key(next)) && this.canBake())
      this.bake(key(next), kind, next, variant, color);
    const [l, t, r, b] = ART[kind].box;
    const k = px / 100;
    const st: Stamp = { slot, x: l * k, y: t * k, w: (r - l) * k, h: (b - t) * k };
    // Close to the smaller level: lay it over, fully at the change.
    const toSmaller = wanted - exact;
    if (wanted > 0 && wanted <= this.levels - 1 && toSmaller > BLEND_FROM) {
      const under = this.atlas.get(key(wanted - 1));
      if (under && under !== slot) {
        st.over = under;
        st.overAlpha = (toSmaller - BLEND_FROM) / (1 - BLEND_FROM);
      }
    }
    return st;
  }

  /** Copies a stamp with its foot at (x, y). */
  stamp(ctx: Ctx, st: Stamp, x: number, y: number): void {
    const s = st.slot;
    const sheet = this.atlas.canvas;
    ctx.drawImage(sheet, s.x, s.y, s.w, s.h, x + st.x, y + st.y, st.w, st.h);
    if (!st.over || !st.overAlpha) return;
    const o = st.over;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * st.overAlpha;
    ctx.drawImage(sheet, o.x, o.y, o.w, o.h, x + st.x, y + st.y, st.w, st.h);
    ctx.globalAlpha = alpha;
  }

  /**
   * Not a baking frame, or over its allowance: something already baked stands in. Best is
   * the same size in another boil variant (the eye cannot tell), then a larger size (shrunk,
   * it stays sharp), then one level smaller; only then any size, rather than nothing.
   */
  private standIn(kind: SpriteKind, level: number, variant: number, color: string) {
    const find = (l: number) => {
      if (l < 0 || l >= LEVELS) return undefined;
      for (let v = 0; v < BOIL_VARIANTS; v++) {
        const slot = this.atlas.get(`s|${kind}|${l}|${(variant + v) % BOIL_VARIANTS}|${color}`);
        if (slot) return slot;
      }
      return undefined;
    };
    let slot = find(level) ?? find(level + 1) ?? find(level + 2) ?? find(level - 1);
    for (let off = 2; off < LEVELS && !slot; off++)
      slot = find(level - off) ?? find(level + off + 1);
    return slot;
  }

  private canBake(): boolean {
    return this.atlas.open && this.spentMs <= BAKE_BUDGET_MS;
  }

  private bake(key: string, kind: SpriteKind, level: number, variant: number, color: string) {
    const started = performance.now();
    const px = BASE_PX * STEP ** level;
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
      ctx.save();
      paintArt(pen, art, lwPx / (px / 100), color);
      ctx.restore();
      tintBaked(ctx, this.light, kind, [l, t, r - l, b - t]);
    });
    this.spentMs += performance.now() - started;
    return slot;
  }
}

/**
 * Washes what was just baked in the light of the hour: golden at sunset, bluish-grey under
 * clouds. Only the drawing's own pixels take it (source-atop). The sun is the light itself;
 * clouds take the colour of the sky's light instead.
 */
export function tintBaked(
  ctx: Ctx,
  light: Light | null,
  kind: SpriteKind | 'rider',
  [x, y, w, h]: readonly number[],
): void {
  if (!light || kind === 'sun') return;
  const cloud = kind === 'cloud';
  const amount = cloud ? 0.55 : light.tintAmount * 0.75;
  if (amount <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = amount;
  ctx.fillStyle = cloud ? light.cloudTint : light.tint;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}
