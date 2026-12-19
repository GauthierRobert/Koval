/**
 * What hangs behind the road: the sky, the panorama of hills on the horizon and the paper
 * laid over the whole picture (their painting is in sketch-backdrop). Each is painted once
 * and then copied, and painting one takes tens of milliseconds, so none is ever painted in
 * the frame that needs it, except the very first:
 * - the next country's sky and hills are painted on the way to it, a step every few frames,
 *   and are simply swapped in at the border (one fading into the other);
 * - when the picture changes size or sharpness, the ones on screen stay, stretched, until
 *   their replacements have been painted the same way.
 * Painted in the frame of the change, they froze the ride for a quarter of a second at every
 * border and at every change of quality.
 */
import { PANORAMA_W, StagedBake, paperSteps, panoramaSteps, skySteps } from './sketch-backdrop';
import { Ctx, Surface, context2d, makeSurface } from './sketch-ink';
import { Light, Look, lit, mixColor } from './sketch-looks';

/** Share of the screen's height the hills take above the horizon. */
const PANORAMA_H = 0.2;
/** The sky is washed over this share of the screen's height, down to the horizon... */
const SKY_H = 0.5;
/** ...and goes on this much higher in its top colour, for the camera that looks up a wall. */
const SKY_ABOVE = 0.12;
/** The hills of one region fade into the next one's over this long, ms. */
const FADE_MS = 3000;
/** A step is painted this long after the one before at the soonest, ms: frames in between. */
const STEP_EVERY_MS = 48;

type Kind = 'sky' | 'panorama' | 'paper';

/** A painted surface: what it shows, and the picture it was painted for. */
interface Cloth {
  surface: Surface;
  /** The country (and hour) it shows. */
  key: string;
  /** The size and sharpness of the picture it was made for. */
  fit: string;
  /** CSS px its surface stands for. */
  w: number;
  h: number;
}

interface Job extends Cloth {
  kind: Kind;
  steps: (() => void)[];
  next: number;
}

/** What a frame needs behind the road. Looks are in the light of the hour already. */
export interface BackclothSpec {
  width: number;
  height: number;
  dpr: number;
  light: Light;
  /**
   * Names the light (and the season): a new one is painted a step at a time and faded in
   * like the next country's, while the one on screen stays (see `daylightAt`).
   */
  lightKey?: string;
  /** Where the sun is drawn, as a share of the width (the sky glows around it). */
  sunX: number;
  /** The country whose sky and hills show, and the one coming next on this road, if any. */
  land: Look;
  next: Look | null;
  /** The paper is only laid on a picture with extras. */
  paper: boolean;
  /** False while the picture's size is still changing: nothing is painted for it yet. */
  steady: boolean;
}

export class Backcloth {
  private sky?: Cloth;
  private panorama?: Cloth;
  private paper?: Cloth;
  /** The previous country's, under the new ones while they fade in. */
  private oldSky?: Cloth;
  private oldPanorama?: Cloth;
  private fadeSince = 0;
  /** Painted and waiting: the next country's, or this one's at the picture's new size. */
  private readonly ready = new Map<string, Cloth>();
  private job: Job | null = null;
  private steppedAt = Number.NEGATIVE_INFINITY;
  private dpr = 1;
  private fit = '';
  /** One pixel to copy a surface onto: that is what makes the browser paint it now. */
  private probe?: Ctx | null;

  constructor(
    private readonly ctx: Ctx,
    private readonly canvas: Surface,
  ) {}

  /** Everything is painted again when next needed (another light, graphics memory lost). */
  drop(): void {
    for (const c of [this.sky, this.panorama, this.paper, this.oldSky, this.oldPanorama])
      release(c);
    for (const c of this.ready.values()) release(c);
    release(this.job);
    this.ready.clear();
    this.sky = this.panorama = this.paper = this.oldSky = this.oldPanorama = undefined;
    this.job = null;
  }

  /**
   * Call once per frame, before drawing. On the first frame everything is painted at once
   * (behind the loading screen); from then on at most one step of one surface per call.
   */
  prepare(spec: BackclothSpec, now = performance.now()): void {
    const { width: W, height: H, dpr } = spec;
    this.dpr = dpr;
    const fit = (this.fit = `${W}x${H}@${dpr}`);
    const lk = spec.lightKey ?? '';
    const skyKey = skyKeyOf(spec.land, lk);
    const panKey = `${lk}|${spec.land.key}`;
    if (!this.sky || !this.panorama) {
      this.sky = finish(this.start('sky', spec, spec.land));
      this.panorama = finish(this.start('panorama', spec, spec.land));
      if (spec.paper) this.paper = finish(this.start('paper', spec, spec.land));
      return;
    }
    if (now - this.fadeSince >= FADE_MS) {
      release(this.oldSky);
      release(this.oldPanorama);
      this.oldSky = this.oldPanorama = undefined;
    }
    // What this frame should show, and what is still to paint for it.
    const wanted: [Kind, Look][] = [];
    const skyOk = this.sky.key === skyKey && this.sky.fit === fit;
    const panOk = this.panorama.key === panKey && this.panorama.fit === fit;
    const newSky = skyOk ? undefined : this.ready.get(`sky|${skyKey}|${fit}`);
    const newPan = panOk ? undefined : this.ready.get(`panorama|${panKey}|${fit}`);
    if (!skyOk && !newSky) wanted.push(['sky', spec.land]);
    if (!panOk && !newPan) wanted.push(['panorama', spec.land]);
    if (!wanted.length && (newSky || newPan)) this.swap(newSky, newPan, now);
    const paperFit = fit;
    const paperKey = paperKeyOf(spec.light);
    if (spec.paper && (this.paper?.fit !== paperFit || this.paper.key !== paperKey)) {
      const made = this.ready.get(`paper|${paperKey}|${paperFit}`);
      if (made) {
        release(this.paper);
        this.paper = made;
        this.ready.delete(`paper|${paperKey}|${paperFit}`);
      } else wanted.push(['paper', spec.land]);
    }
    // Nothing owed to this frame: the next country's, while there is time.
    const next = spec.next;
    if (next && !wanted.length) {
      if (skyKeyOf(next, lk) !== skyKey && !this.ready.has(`sky|${skyKeyOf(next, lk)}|${fit}`))
        wanted.push(['sky', next]);
      if (!this.ready.has(`panorama|${lk}|${next.key}|${fit}`)) wanted.push(['panorama', next]);
    }
    this.forget(spec, fit, paperFit);
    this.work(wanted, spec, now);
  }

  /** The sky down to `horizon` (CSS px), the old one under it while the new one fades in. */
  drawSky(horizon: number, now = performance.now()): void {
    const { ctx } = this;
    if (!this.sky) return;
    const fade = Math.min(1, (now - this.fadeSince) / FADE_MS);
    const old = fade < 1 ? this.oldSky : undefined;
    if (old) this.blitSky(old, horizon);
    ctx.globalAlpha = old ? fade : 1;
    this.blitSky(this.sky, horizon);
    ctx.globalAlpha = 1;
  }

  /** The hills, their foot on `horizon`, scrolled by `drift` CSS px. */
  drawPanorama(drift: number, horizon: number, now = performance.now()): void {
    const { ctx } = this;
    if (!this.panorama) return;
    const fade = Math.min(1, (now - this.fadeSince) / FADE_MS);
    const old = fade < 1 ? this.oldPanorama : undefined;
    if (old) this.blitPanorama(old, drift, horizon);
    ctx.globalAlpha = old ? fade : 1;
    this.blitPanorama(this.panorama, drift, horizon);
    ctx.globalAlpha = 1;
  }

  /**
   * The hills mirrored in a sea that runs to the horizon: upside down about `axis` (CSS
   * px, where the water meets the land on the horizon), squashed to `squash` of their
   * height, `alpha` of them showing, only inside `water` (a polygon, CSS px: x, y pairs).
   * A copy of the panorama already painted: no painting of its own.
   */
  drawReflection(
    drift: number,
    horizon: number,
    axis: number,
    water: readonly number[],
    squash: number,
    alpha: number,
  ): void {
    const { ctx, dpr } = this;
    const cloth = this.panorama;
    if (!cloth || water.length < 6 || alpha <= 0) return;
    const pan = cloth.surface;
    const tw = Math.round(PANORAMA_W * dpr);
    const th = Math.round(cloth.h * dpr);
    const foot = Math.round(horizon * dpr);
    const a = axis * dpr;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.moveTo(water[0] * dpr, water[1] * dpr);
    for (let i = 2; i < water.length; i += 2) ctx.lineTo(water[i] * dpr, water[i + 1] * dpr);
    ctx.closePath();
    ctx.clip();
    ctx.globalAlpha = alpha;
    // Mirrored about the axis: a row above it is drawn below it, `squash` as far.
    ctx.setTransform(1, 0, 0, -squash, 0, a * (1 + squash));
    for (let x = (Math.round(drift * dpr) % tw) - tw; x < this.canvas.width; x += tw)
      ctx.drawImage(pan, 0, 0, pan.width, pan.height, x, foot - th, tw, th);
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * The paper, multiplied over the picture `width` × `height` CSS px. It is kept at the
   * picture's own pixels and copied one for one: stretched from CSS pixels on every frame,
   * the blend of the whole picture through a filter was half of a frame's painting where no
   * graphics card helps. Only one made for another sharpness is stretched, for the few frames
   * until its replacement is painted.
   */
  drawPaper(width: number, height: number): void {
    const { ctx, dpr } = this;
    const paper = this.paper;
    if (!paper) return;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'multiply';
    if (paper.surface.width === this.canvas.width && paper.surface.height === this.canvas.height) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(paper.surface, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else ctx.drawImage(paper.surface, 0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** The new sky and hills take the place of those on screen. */
  private swap(sky: Cloth | undefined, panorama: Cloth | undefined, now: number): void {
    // Another country fades in; the same one at another size just replaces what was there.
    const border = !!panorama && panorama.key !== this.panorama?.key;
    release(this.oldSky);
    release(this.oldPanorama);
    this.oldSky = this.oldPanorama = undefined;
    if (sky) {
      if (border) this.oldSky = this.sky;
      else release(this.sky);
      this.sky = sky;
      this.ready.delete(`sky|${sky.key}|${sky.fit}`);
    }
    if (panorama) {
      if (border) this.oldPanorama = this.panorama;
      else release(this.panorama);
      this.panorama = panorama;
      this.ready.delete(`panorama|${panorama.key}|${panorama.fit}`);
    }
    if (border) this.fadeSince = now;
  }

  /** Lets go of what was painted ahead for a country or a size that is no longer coming. */
  private forget(spec: BackclothSpec, fit: string, paperFit: string): void {
    const lk = spec.lightKey ?? '';
    const keep = new Set([
      `sky|${skyKeyOf(spec.land, lk)}|${fit}`,
      `panorama|${lk}|${spec.land.key}|${fit}`,
      `paper|${paperKeyOf(spec.light)}|${paperFit}`,
    ]);
    if (spec.next) {
      keep.add(`sky|${skyKeyOf(spec.next, lk)}|${fit}`);
      keep.add(`panorama|${lk}|${spec.next.key}|${fit}`);
    }
    for (const [name, cloth] of this.ready) {
      if (keep.has(name)) continue;
      release(cloth);
      this.ready.delete(name);
    }
    const job = this.job;
    if (job && !keep.has(nameOf(job))) {
      release(job);
      this.job = null;
    }
  }

  /** One step of the surface being painted, or the first of the next one wanted. */
  private work(wanted: [Kind, Look][], spec: BackclothSpec, now: number): void {
    if (!spec.steady || now - this.steppedAt < STEP_EVERY_MS) return;
    if (!this.job) {
      const first = wanted[0];
      if (!first) return;
      this.job = this.start(first[0], spec, first[1]);
    }
    const job = this.job;
    this.steppedAt = now;
    job.steps[job.next++]?.();
    this.flush(job.surface);
    if (job.next < job.steps.length) return;
    this.ready.set(nameOf(job), job);
    this.job = null;
  }

  private start(kind: Kind, spec: BackclothSpec, look: Look): Job {
    const { width: W, height: H, dpr, light } = spec;
    const fit = `${W}x${H}@${dpr}`;
    const made = (bake: StagedBake, key: string, w: number, h: number, as = fit): Job => ({
      kind,
      key,
      fit: as,
      w,
      h,
      surface: bake.surface,
      steps: bake.steps,
      next: 0,
    });
    const lk = spec.lightKey ?? '';
    if (kind === 'paper')
      return this.paperJob(made(paperSteps(W, H, light.paper), paperKeyOf(light), W, H));
    if (kind === 'panorama')
      return made(
        panoramaSteps(H * PANORAMA_H, dpr, look),
        `${lk}|${look.key}`,
        PANORAMA_W,
        H * PANORAMA_H,
      );
    // The sky of the hour, washed toward the region's own sky where it has one.
    const own = look.sky;
    const sky = own
      ? (light.sky.map((c, i) => mixColor(c, lit(own.colors[i], light), own.amount)) as [
          string,
          string,
          string,
        ])
      : light.sky;
    const sun = light.sun && { ...light.sun, x: spec.sunX };
    const above = H * SKY_ABOVE;
    const bake = skySteps(W, H * SKY_H, dpr, { ...light, sky, sun }, !!look.airless, above);
    return made(bake, skyKeyOf(look, lk), W, H * SKY_H + above);
  }

  /**
   * The paper is painted in CSS pixels (its grain is that size) and, as a last step, copied
   * to a surface of the picture's own pixels, which is the one kept (see `drawPaper`).
   */
  private paperJob(job: Job): Job {
    const wide = this.canvas.width;
    const tall = this.canvas.height;
    job.steps.push(() => {
      const small = job.surface;
      const full = makeSurface(wide, tall);
      context2d(full, true)?.drawImage(small, 0, 0, wide, tall);
      job.surface = full;
      release({ surface: small });
    });
    return job;
  }

  /**
   * Makes the browser paint what was just drawn on `surface` now. Canvas drawing is only
   * recorded when it is asked for, and painted when the surface is first copied from: left
   * to that, a whole panorama was painted in the frame that first showed it.
   */
  private flush(surface: Surface): void {
    if (this.probe === undefined) this.probe = context2d(makeSurface(1, 1));
    this.probe?.drawImage(surface, 0, 0, 1, 1, 0, 0, 1, 1);
  }

  /**
   * The sky and the hills are copied pixel for pixel, never stretched or set between two
   * pixels: a plain copy costs a tenth of a filtered one where no graphics card helps. Only
   * one made for another size of picture is stretched, for the few frames until its
   * replacement is painted.
   */
  private blitSky(cloth: Cloth, horizon: number): void {
    const { ctx, dpr } = this;
    const sky = cloth.surface;
    const rows = Math.round(horizon * dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (cloth.fit === this.fit) {
      // Hung from the horizon: the palest of the sky always meets the hills.
      const shown = Math.min(sky.height, rows);
      ctx.drawImage(
        sky,
        0,
        sky.height - shown,
        sky.width,
        shown,
        0,
        rows - shown,
        sky.width,
        shown,
      );
    } else {
      const from = Math.round((Math.min(cloth.h, horizon) / cloth.h) * sky.height);
      ctx.drawImage(sky, 0, sky.height - from, sky.width, from, 0, 0, this.canvas.width, rows);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private blitPanorama(cloth: Cloth, drift: number, horizon: number): void {
    const { ctx, dpr } = this;
    const pan = cloth.surface;
    const wide = this.canvas.width;
    const exact = cloth.fit === this.fit;
    // On screen a tile is this wide and tall, device px.
    const tw = exact ? pan.width : Math.round(PANORAMA_W * dpr);
    const th = exact ? pan.height : Math.round((cloth.h * dpr * tw) / (PANORAMA_W * dpr));
    const y = Math.round(horizon * dpr) - th;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let x = (Math.round(drift * dpr) % tw) - tw; x < wide; x += tw) {
      if (!exact) {
        ctx.drawImage(pan, 0, 0, pan.width, pan.height, x, y, tw, th);
        continue;
      }
      // Only the part on screen.
      const from = Math.max(0, -x);
      const span = Math.min(tw - from, wide - Math.max(0, x));
      if (span > 0) ctx.drawImage(pan, from, 0, span, th, Math.max(0, x), y, span, th);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}

function skyKeyOf(look: Look, lightKey = ''): string {
  return `${lightKey}|${look.sky || look.airless ? look.key : ''}`;
}

/** The paper only changes with the hour's colour. */
function paperKeyOf(light: Light): string {
  return light.paper ?? '';
}

function nameOf(cloth: { kind: Kind; key: string; fit: string }): string {
  return `${cloth.kind}|${cloth.key}|${cloth.fit}`;
}

/** Paints all that is left of a job at once. */
function finish(job: Job): Cloth {
  while (job.next < job.steps.length) job.steps[job.next++]();
  return job;
}

/** A surface's memory goes back now, not when the collector gets to it. */
function release(cloth: { surface: Surface } | null | undefined): void {
  if (cloth) cloth.surface.width = cloth.surface.height = 0;
}
