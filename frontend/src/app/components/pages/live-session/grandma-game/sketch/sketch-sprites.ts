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
import acacia from './art/acacia.svg';
import apple from './art/apple.svg';
import bakery from './art/bakery.svg';
import bale from './art/bale.svg';
import ball from './art/ball.svg';
import balloon from './art/balloon.svg';
import bamboo from './art/bamboo.svg';
import banana from './art/banana.svg';
import barn from './art/barn.svg';
import baobab from './art/baobab.svg';
import bench from './art/bench.svg';
import birch from './art/birch.svg';
import boat from './art/boat.svg';
import bush from './art/bush.svg';
import cactus from './art/cactus.svg';
import camel from './art/camel.svg';
import camper from './art/camper.svg';
import cart from './art/cart.svg';
import castle from './art/castle.svg';
import cat from './art/cat.svg';
import chalet from './art/chalet.svg';
import charred from './art/charred.svg';
import cherry from './art/cherry.svg';
import church from './art/church.svg';
import cloud from './art/cloud.svg';
import coral from './art/coral.svg';
import coralarch from './art/coralarch.svg';
import cottage from './art/cottage.svg';
import cow from './art/cow.svg';
import crater from './art/crater.svg';
import cumulus from './art/cumulus.svg';
import cypress from './art/cypress.svg';
import earth from './art/earth.svg';
import elephant from './art/elephant.svg';
import fan from './art/fan.svg';
import fedora from './art/fedora.svg';
import fern from './art/fern.svg';
import fin from './art/fin.svg';
import fish from './art/fish.svg';
import flag from './art/flag.svg';
import floatisle from './art/floatisle.svg';
import flowers from './art/flowers.svg';
import fumarole from './art/fumarole.svg';
import giraffe from './art/giraffe.svg';
import headframe from './art/headframe.svg';
import hedge from './art/hedge.svg';
import highlandcow from './art/highlandcow.svg';
import hobbithole from './art/hobbithole.svg';
import house from './art/house.svg';
import hut from './art/hut.svg';
import icearch from './art/icearch.svg';
import iceberg from './art/iceberg.svg';
import igloo from './art/igloo.svg';
import jellyfish from './art/jellyfish.svg';
import kapok from './art/kapok.svg';
import kelp from './art/kelp.svg';
import lantern from './art/lantern.svg';
import lavarock from './art/lavarock.svg';
import lighthouse from './art/lighthouse.svg';
import mailbox from './art/mailbox.svg';
import marmot from './art/marmot.svg';
import milestone from './art/milestone.svg';
import monolith from './art/monolith.svg';
import oak from './art/oak.svg';
import pagoda from './art/pagoda.svg';
import palm from './art/palm.svg';
import peak from './art/peak.svg';
import penguin from './art/penguin.svg';
import pine from './art/pine.svg';
import pole from './art/pole.svg';
import poplar from './art/poplar.svg';
import pyramid from './art/pyramid.svg';
import rainbow from './art/rainbow.svg';
import rock from './art/rock.svg';
import rocket from './art/rocket.svg';
import rover from './art/rover.svg';
import ruin from './art/ruin.svg';
import serac from './art/serac.svg';
import sheep from './art/sheep.svg';
import shipwreck from './art/shipwreck.svg';
import shoes from './art/shoes.svg';
import skilift from './art/skilift.svg';
import skycastle from './art/skycastle.svg';
import snowman from './art/snowman.svg';
import stones from './art/stones.svg';
import sun from './art/sun.svg';
import sunbare from './art/sunbare.svg';
import tent from './art/tent.svg';
import terril from './art/terril.svg';
import torii from './art/torii.svg';
import tractor from './art/tractor.svg';
import tree from './art/tree.svg';
import tulips from './art/tulips.svg';
import umbrella from './art/umbrella.svg';
import villa from './art/villa.svg';
import willow from './art/willow.svg';
import vines from './art/vines.svg';
import volcano from './art/volcano.svg';
import windmill from './art/windmill.svg';
import { Art, paintArt, parseArt } from './sketch-art';
import { Atlas, Slot } from './sketch-atlas';
import { Ctx, INK, Pen } from './sketch-ink';
import type { Light } from './sketch-looks';
import { Season, bakeColour } from './sketch-seasons';

/** Every drawing of the sketch, by name: one SVG file each (see art/README.md). */
export const ART_FILES = {
  acacia,
  apple,
  bakery,
  bale,
  ball,
  balloon,
  bamboo,
  banana,
  barn,
  baobab,
  bench,
  birch,
  boat,
  bush,
  cactus,
  camel,
  camper,
  cart,
  castle,
  cat,
  chalet,
  charred,
  cherry,
  church,
  cloud,
  coral,
  coralarch,
  cottage,
  cow,
  crater,
  cumulus,
  cypress,
  earth,
  elephant,
  fan,
  fedora,
  fern,
  fin,
  fish,
  flag,
  floatisle,
  flowers,
  fumarole,
  giraffe,
  headframe,
  hedge,
  highlandcow,
  hobbithole,
  house,
  hut,
  icearch,
  iceberg,
  igloo,
  jellyfish,
  kapok,
  kelp,
  lantern,
  lavarock,
  lighthouse,
  mailbox,
  marmot,
  milestone,
  monolith,
  oak,
  pagoda,
  palm,
  peak,
  penguin,
  pine,
  pole,
  poplar,
  pyramid,
  rainbow,
  rock,
  rocket,
  rover,
  ruin,
  serac,
  sheep,
  shipwreck,
  shoes,
  skilift,
  skycastle,
  snowman,
  stones,
  sun,
  sunbare,
  tent,
  terril,
  torii,
  tractor,
  tree,
  tulips,
  umbrella,
  villa,
  willow,
  vines,
  volcano,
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
/**
 * The most of the sheet one drawing may take, from the finest detail to the coarsest. A
 * level's size is a height; a wide drawing (a summit, a tree with a broad crown) at the
 * tallest level would take a sixth of the sheet on its own, and the level below it half as
 * much again: such drawings stop a level or two earlier and are enlarged from there.
 *
 * When the sheet proves too small for what stands by the road (see `coarser`), the share
 * goes down a step: only the drawings that take the most room give up a level, the slim
 * ones (a pole, a poplar, a sign) stay as sharp as they were.
 */
const SHEET_SHARES = [0.06, 0.042, 0.03, 0.021, 0.015, 0.0105] as const;
/**
 * The tallest level worth baking, as a share of the screen's height: a drawing taller than
 * the screen is leaving the picture (the renderer fades it), and a sheet sized for a small
 * screen has no room for drawings made for a large one.
 */
const TALLEST_OF_SCREEN = 0.75;
/**
 * Drawings asked for in one frame, as a share of the sheet's area, past which no more are
 * taken: they are all inked when the next frame begins, and that frame must not be late. A
 * large one always gets in (it is the first past the mark); small ones come by the dozen.
 */
const BAKE_BUDGET_SHARE = 0.012;
/**
 * Share of that budget the far scenery of the full landscape may use. It is drawn first, by
 * the hundred: left the whole budget, it kept the drawings by the road waiting.
 */
const FAR_BAKE_SHARE = 0.35;
/**
 * Where a drawing stands, which says how much of the sheet it may take:
 * - `road`: by the road, seen close and sharp: every level, every variant;
 * - `field`: out in the fields. It is only large when it passes at the edge of the picture,
 *   for a moment: it stops at `TOP_LEVEL.field` and is enlarged from there;
 * - `far`: the far scenery of the full landscape, by the hundred: small levels and a single
 *   variant (it does not boil).
 * Given every level, the fields crowded the sheet until the drawings by the road, the ones
 * looked at, were inked coarser to make room (see `coarser`).
 */
export type Reach = 'road' | 'field' | 'far';
/** Tallest level by reach: 640 px, 10 × √2^9 = 226 px, 10 × √2^7 = 113 px. */
const TOP_LEVEL: Record<Reach, number> = { road: LEVELS - 1, field: 9, far: 7 };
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

/** A sharpness (device px per CSS px) as it is written in a drawing's name on the sheet. */
export function resolutionTag(dpr: number): string {
  return String(Math.round(dpr * 1000));
}

export class SpriteCache {
  /** How far down `SHEET_SHARES` the sheet had to go. */
  private coarse = 0;
  /** The tallest level this screen needs (see `TALLEST_OF_SCREEN`). */
  private ceiling = LEVELS - 1;
  private light: Light | null = null;
  /** The tallest level each kind is baked at (see `SHEET_SHARES`), on a sheet this wide. */
  private readonly tops = new Map<SpriteKind, number>();
  private topsSide = 0;
  private res: string;
  /**
   * The sharpness before the last change, and how many levels up a drawing of the same size
   * in pixels was then: its drawings stand in until those of the new one are inked.
   */
  private before: { res: string; shift: number } | null = null;

  /** Names the light and the season the drawings are baked in (part of their names). */
  private tag = '';
  private season: Season = 'summer';

  constructor(
    private readonly atlas: Atlas,
    private dpr: number,
  ) {
    this.res = resolutionTag(dpr);
  }

  /**
   * Another sharpness: drawings are inked for it from now on, as they are asked for; those
   * on the sheet stand in meanwhile. True when it changed.
   */
  setResolution(dpr: number): boolean {
    const res = resolutionTag(dpr) + this.tag;
    if (res === this.res) return false;
    this.before = { res: this.res, shift: Math.round(Math.log(dpr / this.dpr) / Math.log(STEP)) };
    this.dpr = dpr;
    this.res = res;
    this.tops.clear();
    this.coarse = 0;
    return true;
  }

  /**
   * The light (and the season) drawings are baked in, named by `tag`. A new tag is taken as
   * a new sharpness of the same size: drawings are inked in it as they are asked for, those
   * of the light before standing in meanwhile (the renderer wipes the sheet instead when the
   * light changes all at once).
   */
  setLight(light: Light, tag = '', season: Season = 'summer'): void {
    this.light = light;
    this.season = season;
    const suffix = tag ? `~${tag}` : '';
    if (suffix === this.tag) return;
    this.tag = suffix;
    this.before = { res: this.res, shift: 0 };
    this.res = resolutionTag(this.dpr) + suffix;
  }

  /** Call once per frame: the drawings asked for during the last one are inked. */
  beginFrame(): void {
    this.atlas.beginFrame();
  }

  /** The height drawings are made for, CSS px. */
  setScreen(height: number): void {
    const level = Math.ceil(Math.log((height * TALLEST_OF_SCREEN) / BASE_PX) / Math.log(STEP));
    this.ceiling = Math.min(LEVELS - 1, Math.max(MIN_LEVELS - 1, level));
  }

  /** How fine the largest drawings are inked: `SHEET_SHARES.length` at best, 1 at worst. */
  get detail(): number {
    return SHEET_SHARES.length - this.coarse;
  }

  set detail(detail: number) {
    const coarse = Math.max(0, Math.min(SHEET_SHARES.length - 1, SHEET_SHARES.length - detail));
    if (coarse === this.coarse) return;
    this.coarse = coarse;
    this.tops.clear();
  }

  /** The largest drawings take less of the sheet: they are enlarged from a level below. */
  coarser(): void {
    this.detail--;
  }

  /** The way back, when the sheet has had room for a while. False at the finest already. */
  finer(): boolean {
    if (!this.coarse) return false;
    this.detail++;
    return true;
  }

  /**
   * The stamp for `kind` drawn `px` tall, in boil `variant`. Null when too small to see.
   *
   * A drawing is copied from the smallest level at least its size. Lines and shading are
   * baked for that level, so passing from one level to the next would change the drawing at
   * once: near the change the next level is laid over it, more and more, and the change
   * happens where the two look the same. The level a growing drawing needs next is baked
   * ahead of time, so it is never missing when the drawing gets there: a drawing asked for
   * now is on the sheet from the next frame, and something already baked stands in for it.
   */
  get(
    kind: SpriteKind,
    px: number,
    variant: number,
    color = INK,
    reach: Reach = 'road',
  ): Stamp | null {
    if (px < 4) return null;
    const exact = Math.log(px / BASE_PX) / Math.log(STEP);
    const far = reach === 'far';
    if (far) variant = 0;
    const top = Math.min(this.ceiling, this.topLevel(kind), TOP_LEVEL[reach]);
    const wanted = Math.min(top, Math.max(0, Math.ceil(exact)));
    const key = (level: number) => `s${this.res}|${kind}|${level}|${variant}|${color}`;
    let slot = this.atlas.get(key(wanted));
    if (!slot && this.canBake(far))
      slot = this.bake(key(wanted), kind, wanted, variant, color) ?? undefined;
    slot ??= this.standIn(this.res, kind, wanted, variant, color);
    const before = this.before;
    if (!slot && before)
      slot = this.standIn(before.res, kind, wanted + before.shift, variant, color);
    if (!slot) return null;
    // Growing past half way to the next level: bake it now, while there is time.
    const next = wanted + 1;
    if (exact > wanted - 0.5 && next <= top && !this.atlas.get(key(next)) && this.canBake(far))
      this.bake(key(next), kind, next, variant, color);
    const [l, t, r, b] = ART[kind].box;
    const k = px / 100;
    const st: Stamp = { slot, x: l * k, y: t * k, w: (r - l) * k, h: (b - t) * k };
    // Close to the smaller level: lay it over, fully at the change.
    const toSmaller = wanted - exact;
    if (wanted > 0 && toSmaller > BLEND_FROM) {
      const under = this.atlas.get(key(wanted - 1));
      if (under && under !== slot) {
        st.over = under;
        st.overAlpha = (toSmaller - BLEND_FROM) / (1 - BLEND_FROM);
      }
    }
    return st;
  }

  /**
   * Copies a stamp with its foot at (x, y); with `above`, only what of it is higher on screen
   * than that line (a drawing half behind a crest). Cut from the sheet, not clipped: a clip
   * is a state change of its own, and between two copies it keeps the browser from sending
   * them to the graphics card together.
   */
  stamp(ctx: Ctx, st: Stamp, x: number, y: number, above = Infinity): void {
    const s = st.slot;
    const top = y + st.y;
    const share = above >= top + st.h ? 1 : (above - top) / st.h;
    if (share <= 0) return;
    const h = st.h * share;
    ctx.drawImage(s.sheet, s.x, s.y, s.w, s.h * share, x + st.x, top, st.w, h);
    if (!st.over || !st.overAlpha) return;
    const o = st.over;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * st.overAlpha;
    ctx.drawImage(o.sheet, o.x, o.y, o.w, o.h * share, x + st.x, top, st.w, h);
    ctx.globalAlpha = alpha;
  }

  /** The largest size `kind` is inked at, CSS px tall: drawn larger, it is enlarged from that. */
  sharpest(kind: SpriteKind, reach: Reach = 'road'): number {
    const top = Math.min(this.ceiling, this.topLevel(kind), TOP_LEVEL[reach]);
    return BASE_PX * STEP ** top;
  }

  /** The tallest level `kind` is baked at: the last one that leaves the sheet to the others. */
  private topLevel(kind: SpriteKind): number {
    if (this.topsSide !== this.atlas.side) {
      this.tops.clear();
      this.topsSide = this.atlas.side;
    }
    let top = this.tops.get(kind);
    if (top === undefined) {
      const [l, t, r, b] = ART[kind].box;
      const room = this.atlas.side * this.atlas.side * SHEET_SHARES[this.coarse];
      const fits = this.atlas.largest / Math.max(r - l, b - t);
      const px = (100 / this.dpr) * Math.min(fits, Math.sqrt(room / ((r - l) * (b - t))));
      top = Math.floor(Math.log(px / BASE_PX) / Math.log(STEP));
      top = Math.min(LEVELS - 1, Math.max(MIN_LEVELS - 1, top));
      this.tops.set(kind, top);
    }
    return top;
  }

  /**
   * Not a baking frame, or over its allowance: something already baked stands in. Best is
   * the same size in another boil variant (the eye cannot tell), then a larger size (shrunk,
   * it stays sharp), then one level smaller; only then any size, rather than nothing.
   */
  private standIn(res: string, kind: SpriteKind, level: number, variant: number, color: string) {
    const find = (l: number) => {
      if (l < 0 || l >= LEVELS) return undefined;
      for (let v = 0; v < BOIL_VARIANTS; v++) {
        const name = `s${res}|${kind}|${l}|${(variant + v) % BOIL_VARIANTS}|${color}`;
        const slot = this.atlas.get(name);
        if (slot) return slot;
      }
      return undefined;
    };
    let slot = find(level) ?? find(level + 1) ?? find(level + 2) ?? find(level - 1);
    for (let off = 2; off < LEVELS && !slot; off++)
      slot = find(level - off) ?? find(level + off + 1);
    return slot;
  }

  private canBake(far: boolean): boolean {
    const whole = this.atlas.side * this.atlas.side * BAKE_BUDGET_SHARE;
    const budget = far ? whole * FAR_BAKE_SHARE : whole;
    return this.atlas.eager || (this.atlas.open && this.atlas.waitingArea <= budget);
  }

  /** Asks the sheet for a drawing: there from the next frame (at once while warming up). */
  private bake(key: string, kind: SpriteKind, level: number, variant: number, color: string) {
    const px = BASE_PX * STEP ** level;
    const art = ART[kind];
    const [l, t, r, b] = art.box;
    const k = (px / 100) * this.dpr;
    const w = Math.max(1, Math.ceil((r - l) * k));
    const h = Math.max(1, Math.ceil((b - t) * k));
    return this.atlas.add(key, w, h, (ctx) => {
      ctx.transform(k, 0, 0, k, -l * k, -t * k);
      // Ink width in px at this size, expressed in units: near drawings get bolder lines.
      const lwPx = Math.min(3, Math.max(0.8, px / MEAN_SHRINK / 42)) * MEAN_SHRINK;
      const pen = new Pen(ctx, KIND_INDEX[kind] * 7919 + variant * 104729 + 17);
      ctx.save();
      paintArt(pen, art, lwPx / (px / 100), color, bakeColour(kind, this.light, this.season));
      ctx.restore();
      tintBaked(ctx, this.light, kind, [l, t, r - l, b - t]);
    });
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
  if (!light || kind === 'sun' || kind === 'sunbare') return;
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
