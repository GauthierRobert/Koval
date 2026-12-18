/**
 * What is painted once per screen size and then only copied: the sky (a blue wash paling to
 * the horizon, wetter in places, warm around the sun) and the panorama on the horizon (far
 * blue mountains, nearer hills, and on the nearest ones what the country is known for, small
 * against the sky: windmills, cypresses, a hill town, pines, buttes). The panorama is
 * seamless, so it can scroll as the road turns, and melts into the haze at its foot.
 *
 * Both are baked on surfaces of whole device pixels and painted to their last row: an opaque
 * surface starts black, and a last row covered by a fraction showed as a dark line.
 */
import { Ctx, PAPER, Pen, Surface, context2d, hash, makeSurface, mix } from './sketch-ink';
import { paintLandmarks } from './sketch-landmarks';
import type { Light, Look, Skyline } from './sketch-looks';

function canvasOf(w: number, h: number, opaque = false): [Surface, Ctx | null] {
  const c = makeSurface(Math.ceil(w), Math.ceil(h));
  return [c, context2d(c, opaque)];
}

/**
 * A surface painted in several steps. Painting a sky or a range of hills takes tens of
 * milliseconds; done in one frame, the ride stops for that long. The steps are run one at a
 * time, frames apart (see sketch-backcloth), or all at once behind the loading screen.
 */
export interface StagedBake {
  surface: Surface;
  steps: (() => void)[];
}

function all(bake: StagedBake): Surface {
  for (const step of bake.steps) step();
  return bake.surface;
}

/**
 * The sky from the top of the screen down to the horizon, `width` × `height` px, and `above`
 * px more of its top colour over it for a camera that looks up a wall.
 */
export function bakeSky(
  width: number,
  height: number,
  dpr: number,
  light: Light,
  clear = false,
  above = 0,
): Surface {
  return all(skySteps(width, height, dpr, light, clear, above));
}

export function skySteps(
  width: number,
  height: number,
  dpr: number,
  light: Light,
  /** No air: the colour alone, with none of the blooms and streaks of cloud. */
  clear = false,
  above = 0,
): StagedBake {
  const [c, ctx] = canvasOf(width * dpr, (height + above) * dpr, true);
  if (!ctx) return { surface: c, steps: [] };
  // Scaled so that the sky covers every pixel of the surface, the last row too.
  ctx.scale(c.width / width, c.height / (height + above));
  ctx.translate(0, above);
  const blooms = (from: number, to: number) => {
    // Where the brush carried more water, the colour lifted: pale blooms, a few deeper pools.
    for (let i = from; i < to; i++) {
      const x = hash(i * 7 + 1) * width;
      const y = hash(i * 7 + 2) * height * 0.8;
      const r = (0.08 + hash(i * 7 + 3) * 0.18) * width;
      const deep = i % 4 === 0;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, deep ? 'rgba(70,95,140,0.12)' : 'rgba(255,255,255,0.2)');
      g.addColorStop(0.7, deep ? 'rgba(70,95,140,0.04)' : 'rgba(255,255,255,0.06)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, 0.4);
      ctx.translate(-x, -y);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
  };
  const wash = () => {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, light.sky[0]);
    g.addColorStop(0.5, light.sky[1]);
    g.addColorStop(0.86, light.sky[2]);
    g.addColorStop(1, mix(light.sky[2], '#ffffff', clear ? 0.08 : 0.25));
    ctx.fillStyle = g;
    ctx.fillRect(0, -above, width, height + above);
  };
  if (clear) return { surface: c, steps: [wash] };
  const streaks = () => {
    // High thin streaks of cloud, laid wet-in-wet: soft and pale, never inked.
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    for (let i = 0; i < 9; i++) {
      const y = height * (0.12 + hash(i * 5 + 40) * 0.5);
      const x = hash(i * 5 + 41) * width;
      const len = width * (0.12 + hash(i * 5 + 42) * 0.22);
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.ellipse(
          x + (k - 2) * len * 0.22,
          y + Math.sin(k * 1.7 + i) * 3,
          len * (0.18 + hash(i * 31 + k) * 0.14),
          2 + hash(i * 17 + k) * 3,
          -0.03,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    if (!light.sun) return;
    // The sun warms its corner of the sky.
    const sx = width * light.sun.x;
    // The sky is baked taller than any camera shows and hangs from the horizon: the glow
    // sits where the sun is drawn on the default camera.
    const sy = height * (light.sun.y * 2 + 0.2);
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, Math.min(width, height) * 0.8);
    glow.addColorStop(0, light.glow);
    glow.addColorStop(
      0.35,
      light.glow.replace(/[\d.]+\)$/, (a) => `${Number.parseFloat(a) * 0.4})`),
    );
    glow.addColorStop(1, light.glow.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = glow;
    ctx.fillRect(0, -above, width, height + above);
  };
  const speckle = (part: number) => () => {
    ctx.translate(0, -above);
    grain(ctx, width, height + above, 0.035, part, SKY_GRAIN_PARTS);
    ctx.translate(0, above);
  };
  return {
    surface: c,
    steps: [
      () => {
        wash();
        blooms(0, 15);
      },
      () => blooms(15, 30),
      streaks,
      ...Array.from({ length: SKY_GRAIN_PARTS }, (_, part) => speckle(part)),
    ],
  };
}

const SKY_GRAIN_PARTS = 4;

/**
 * Paper grain: a fine speckle, lighter and darker, as the paper's tooth catches the paint.
 * `part` of `parts`: the speckle of a whole sky is the slowest thing to paint in it, so a
 * sky painted ahead lays it in several goes.
 */
function grain(ctx: Ctx, width: number, height: number, alpha: number, part = 0, parts = 1): void {
  const count = Math.round((width * height) / 90);
  const from = Math.round((count * part) / parts);
  const to = Math.round((count * (part + 1)) / parts);
  ctx.save();
  for (const [color, seed] of [
    ['#ffffff', 1],
    ['#5a5046', 2],
  ] as const) {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * (seed === 1 ? 1.4 : 1);
    ctx.beginPath();
    for (let i = from; i < to; i++) {
      const x = hash(i * 3 + seed * 99991) * width;
      const y = hash(i * 3 + 1 + seed * 99991) * height;
      ctx.rect(x, y, 1, 1);
    }
    ctx.fill();
  }
  ctx.restore();
}

export const PANORAMA_W = 2400;

/** Periodic ridge height over the panorama width, in [0, 1]. */
function ridge(x: number, seed: number, sharp: number): number {
  const t = (x / PANORAMA_W) * Math.PI * 2;
  let v = 0;
  const parts: [number, number][] = [
    [2, 0.4],
    [3, 0.25],
    [7, 0.18],
    [13, 0.1],
    [29, 0.05 * sharp],
    [53, 0.025 * sharp],
  ];
  for (const [k, a] of parts) v += a * Math.sin(k * t + seed * k * 1.3);
  return Math.min(1, Math.max(0, 0.5 + v * 0.9));
}

/** A butte's profile: flat tops, steep sides, the plain between. */
function butte(v: number): number {
  const t = Math.min(1, Math.max(0, (v - 0.48) / 0.08));
  return 0.12 + t * t * (3 - 2 * t) * 0.85 + (v - 0.5) * 0.06;
}

interface Range {
  seed: number;
  /** Crest line: `base` + up to `amp`, as shares of the height from the top. */
  base: number;
  amp: number;
  sharp: number;
  fill: string;
  ink: string;
  /** The slopes away from the light, a darker wash. */
  shade: string;
  /** Hatched shade on the slopes away from the light: line spacing, 0 for none. */
  shadeGap: number;
  /** Little dabs of trees over the range (woods), per 100 px. */
  woods: number;
  flatTops: boolean;
}

/** Far to near: the air between pales and blues what is far away. */
function rangesOf(look: Look): Range[] {
  const h = look.hills.height;
  // Flat country keeps a low line of far woods; the Alps fill the panorama.
  const tall = 0.25 + h * 0.75;
  const flat = look.skyline === 'buttes';
  // Woods on the hills only where trees grow (not on ice, clouds or the sea floor).
  const bare = flat || look.skyline === 'none' || look.skyline === 'seracs';
  const green = !bare && look.hills.height < 0.9;
  return [
    {
      seed: 4,
      base: 1 - 0.94 * tall,
      amp: 0.74 * tall,
      sharp: 0.6 + h * 1.4,
      fill: look.hills.far,
      ink: mix(look.hills.far, '#3c4658', 0.4),
      shade: mix(look.hills.far, '#4a5878', 0.22),
      shadeGap: 5,
      woods: 0,
      flatTops: flat,
    },
    {
      seed: 9,
      base: 1 - 0.6 * tall,
      amp: 0.44 * tall,
      sharp: 0.4 + h,
      fill: look.hills.mid,
      ink: mix(look.hills.mid, '#3c4a40', 0.4),
      shade: mix(look.hills.mid, '#3c4a58', 0.2),
      shadeGap: 4,
      woods: green ? 9 : 0,
      flatTops: flat,
    },
    {
      seed: 15,
      base: 0.7,
      amp: 0.22,
      sharp: 0.4,
      fill: look.hills.near,
      ink: mix(look.hills.near, '#3a4430', 0.45),
      shade: mix(look.hills.near, '#4a5a3a', 0.16),
      shadeGap: 0,
      woods: green ? 16 : 0,
      flatTops: false,
    },
  ];
}

/**
 * The panorama: `height` px tall (its bottom sits on the horizon), PANORAMA_W wide, tiling
 * seamlessly. Each range is a wash darker on the slopes turned from the light, inked along
 * its crest; the nearest carries the country's silhouettes and melts into the haze.
 */
export function bakePanorama(height: number, dpr: number, look: Look): Surface {
  return all(panoramaSteps(height, dpr, look));
}

/** The panorama in steps: each range's wash, its shade, its hatching, then what stands on it. */
export function panoramaSteps(height: number, dpr: number, look: Look): StagedBake {
  const [c, ctx] = canvasOf(PANORAMA_W * dpr, height * dpr);
  if (!ctx) return { surface: c, steps: [] };
  ctx.scale(c.width / PANORAMA_W, c.height / height);
  const pen = new Pen(ctx, 77);
  const steps: (() => void)[] = [];
  const ranges = rangesOf(look);
  const crests = ranges.map((range) => (x: number) => {
    const v = ridge(x, range.seed, range.sharp);
    const r = range.flatTops ? butte(v) : v;
    return (range.base + (1 - r) * range.amp) * height;
  });
  ranges.forEach((range, index) => {
    const yAt = crests[index];
    const line = new Path2D();
    const body = new Path2D();
    const outline = () => {
      body.moveTo(0, height);
      for (let x = 0; x <= PANORAMA_W; x += 4) {
        const y = yAt(x);
        if (x === 0) line.moveTo(x, y);
        else line.lineTo(x, y);
        body.lineTo(x, y);
      }
      body.lineTo(PANORAMA_W, height);
      body.closePath();
    };
    steps.push(() => {
      outline();
      const fade = ctx.createLinearGradient(0, range.base * height, 0, height);
      fade.addColorStop(0, range.fill);
      fade.addColorStop(1, mix(range.fill, look.haze, 0.75));
      ctx.fillStyle = fade;
      ctx.fill(body);
    });
    steps.push(() => {
      ctx.save();
      ctx.clip(body);
      shadeSlopes(ctx, yAt, height, range);
      ctx.restore();
    });
    if (range.shadeGap)
      steps.push(() => {
        const shade = slopePath(yAt, height * 0.22);
        const style = { width: 0.55, color: range.ink, rough: 0.4 };
        ctx.save();
        ctx.clip(body);
        ctx.globalAlpha = 0.55;
        pen.hatch(0, 0, PANORAMA_W, height, range.shadeGap, 1.15, style, shade);
        ctx.globalAlpha = 1;
        ctx.restore();
      });
    steps.push(() => {
      ctx.save();
      ctx.clip(body);
      if (look.hills.snow && index === 0) snowCaps(ctx, yAt, height, range);
      if (range.flatTops) strata(ctx, yAt, height, range);
      if (range.woods) woods(ctx, yAt, height, range, index);
      ctx.restore();
      ctx.lineWidth = index === 2 ? 1.1 : 0.9;
      ctx.strokeStyle = range.ink;
      ctx.lineJoin = 'round';
      ctx.globalAlpha = index === 0 ? 0.55 : 0.75;
      ctx.stroke(line);
      ctx.globalAlpha = 1;
      if (index === 2) skyline(ctx, yAt, height, look, range);
    });
    // The country's landmark stands behind the middle range, which hides its foot.
    if (index === 0 && look.landmark)
      steps.push(() => {
        // Just under the lowest dip of the middle range across the landmark's width:
        // high enough to show it whole, low enough that no gap shows its foot.
        const footAt = (x: number) => {
          let low = 0;
          for (let dx = -60; dx <= 60; dx += 6) low = Math.max(low, crests[1](x + dx));
          return Math.min(height * 0.97, low + height * 0.02);
        };
        paintLandmarks(ctx, look, PANORAMA_W, height, footAt);
      });
  });
  steps.push(() => {
    // The foot of the panorama melts into the haze, where the farthest fields begin.
    const haze = ctx.createLinearGradient(0, height * 0.72, 0, height);
    haze.addColorStop(0, hexAlpha(look.haze, 0));
    haze.addColorStop(1, hexAlpha(look.haze, 0.85));
    ctx.fillStyle = haze;
    ctx.fillRect(0, height * 0.72, PANORAMA_W, height * 0.28);
  });
  return { surface: c, steps };
}

/** The crest falls this many px per px where the side in shade is at its deepest. */
const SHADE_FULL = 0.45;

/**
 * A band under the crest wherever the crest goes down to the right: the side in shade, as
 * deep as the crest falls steeply. Of one depth wherever the crest fell at all, the band
 * ended on a vertical edge at every summit and every valley and the ranges looked built of
 * pale and dark boxes (on the Moon's grey hills there was little else to see).
 */
function slopePath(yAt: (x: number) => number, band: number): Path2D {
  const shade = new Path2D();
  const deep = (x: number) =>
    band * Math.min(1, Math.max(0, (yAt(x + 4) - yAt(x - 4)) / 8 / SHADE_FULL));
  let d0 = deep(0);
  for (let x = 0; x < PANORAMA_W; x += 4) {
    const d1 = deep(x + 4);
    if (d0 > 0.3 || d1 > 0.3) {
      const y0 = yAt(x);
      const y1 = yAt(x + 4);
      shade.moveTo(x, y0);
      shade.lineTo(x + 4.5, y1);
      shade.lineTo(x + 4.5, y1 + d1);
      shade.lineTo(x, y0 + d0);
      shade.closePath();
    }
    d0 = d1;
  }
  return shade;
}

/** The shaded slopes, a soft wash that thins downhill. */
function shadeSlopes(ctx: Ctx, yAt: (x: number) => number, height: number, range: Range): void {
  ctx.fillStyle = range.shade;
  ctx.globalAlpha = 0.55;
  ctx.fill(slopePath(yAt, height * 0.12));
  ctx.globalAlpha = 0.3;
  ctx.fill(slopePath(yAt, height * 0.3));
  ctx.globalAlpha = 1;
}

/** Snow on what stands above the snow line, bluish in the shade. */
function snowCaps(ctx: Ctx, yAt: (x: number) => number, height: number, range: Range): void {
  const line = height * (range.base + range.amp * 0.42);
  const cap = new Path2D();
  for (let x = 0; x <= PANORAMA_W; x += 4) {
    // A ragged lower edge: snow lies deeper in the gullies.
    const y = Math.max(
      yAt(x),
      line + Math.sin(x * 0.11) * 5 + Math.sin(x * 0.037) * 9 + Math.sin(x * 0.43) * 2.5,
    );
    if (x === 0) cap.moveTo(x, y);
    else cap.lineTo(x, y);
  }
  cap.lineTo(PANORAMA_W, 0);
  cap.lineTo(0, 0);
  cap.closePath();
  ctx.fillStyle = '#f5f7f9';
  ctx.fill(cap);
  ctx.save();
  ctx.clip(cap);
  ctx.fillStyle = '#c9d4e2';
  ctx.globalAlpha = 0.85;
  ctx.fill(slopePath(yAt, height * 0.35));
  ctx.restore();
}

/** Layered rock on the buttes: thin bands across their faces. */
function strata(ctx: Ctx, yAt: (x: number) => number, height: number, range: Range): void {
  ctx.strokeStyle = range.ink;
  ctx.lineWidth = 0.5;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  for (let k = 1; k <= 4; k++) {
    const y = height * (range.base + range.amp * (0.12 + k * 0.1));
    for (let x = 0; x < PANORAMA_W; x += 4) {
      if (yAt(x) > y - 1) continue;
      ctx.moveTo(x, y + Math.sin(x * 0.05 + k) * 0.6);
      ctx.lineTo(x + 4, y + Math.sin((x + 4) * 0.05 + k) * 0.6);
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Woods: dabs of a darker green, thick on the upper slopes, in clumps. */
function woods(
  ctx: Ctx,
  yAt: (x: number) => number,
  height: number,
  range: Range,
  index: number,
): void {
  const n = Math.round((PANORAMA_W / 100) * range.woods);
  const dark = mix(range.fill, '#2f4a32', index === 2 ? 0.32 : 0.22);
  const lit = mix(range.fill, '#ffffff', 0.12);
  const r0 = index === 2 ? 1.6 : 1.1;
  for (let i = 0; i < n; i++) {
    // Clumped: woods gather in patches along the range.
    const patch = Math.floor(hash(i * 13 + index * 7) * 24);
    const x = ((patch + 0.5) / 24) * PANORAMA_W + (hash(i * 3 + index) - 0.5) * 120;
    const crest = yAt(((x % PANORAMA_W) + PANORAMA_W) % PANORAMA_W);
    const y = crest + (0.02 + hash(i * 5 + index) ** 2 * 0.4) * (height - crest);
    const r = r0 * (0.8 + hash(i * 7 + index) * 0.8);
    for (const dx of [0, -PANORAMA_W, PANORAMA_W]) {
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(x + dx, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.arc(x + dx - r * 0.35, y - r * 0.35, r * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Places along the nearest crest, the same on every bake. */
function spots(count: number, seed: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++)
    out.push(((i + 0.2 + hash(i * 17 + seed) * 0.6) / count) * PANORAMA_W);
  return out;
}

/** The country's silhouettes on the nearest crest, small and hazy against the sky. */
function skyline(
  ctx: Ctx,
  yAt: (x: number) => number,
  height: number,
  look: Look,
  range: Range,
): void {
  const ink = mix(range.fill, '#2e3426', 0.5);
  const dark = mix(range.fill, '#2f4030', 0.38);
  const at = (x: number) => yAt(((x % PANORAMA_W) + PANORAMA_W) % PANORAMA_W) + 1.2;
  const kind: Skyline = look.skyline;
  const each = (count: number, seed: number, draw: (x: number, i: number) => void) => {
    spots(count, seed).forEach((x, i) => {
      for (const dx of [0, -PANORAMA_W, PANORAMA_W]) draw(x + dx, i);
    });
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'windmills') {
    each(7, 3, (x, i) => windmill(ctx, x, at(x), 11 + hash(i) * 6, ink, i));
    each(10, 9, (x, i) => trees(ctx, x, at(x), 5, dark, 'round', hash(i + 40)));
    each(5, 21, (x, i) => farm(ctx, x, at(x), 5 + hash(i) * 2, ink, look));
  } else if (kind === 'cypresses') {
    each(16, 4, (x, i) => trees(ctx, x, at(x), 4 + Math.floor(hash(i) * 4), dark, 'cypress', i));
    each(2, 11, (x) => town(ctx, x, at(x), 1.2, ink, look));
  } else if (kind === 'forest') {
    forestLine(ctx, at, dark);
    each(3, 6, (x) => steeple(ctx, x, at(x), 1, ink, look));
  } else if (kind === 'pines') {
    each(22, 8, (x, i) => trees(ctx, x, at(x), 3 + Math.floor(hash(i) * 6), dark, 'pine', i));
    each(3, 13, (x) => chalet(ctx, x, at(x), ink, look));
  } else if (kind === 'villages') {
    each(4, 5, (x) => town(ctx, x, at(x), 0.8, ink, look));
    each(14, 12, (x, i) => trees(ctx, x, at(x), 2 + Math.floor(hash(i) * 3), dark, 'round', i));
  } else if (kind === 'buttes') {
    each(26, 14, (x, i) => saguaro(ctx, x, at(x), 6 + hash(i * 3) * 6, dark, i));
  } else if (kind === 'jungle') {
    forestLine(ctx, at, dark);
    each(18, 17, (x, i) => trees(ctx, x, at(x), 2 + Math.floor(hash(i) * 3), dark, 'round', i + 7));
  } else if (kind === 'seracs') {
    each(30, 19, (x, i) => spire(ctx, x, at(x), 5 + hash(i * 5) * 9, ink, range.fill));
  }
  void height;
}

/** An ice spire on the glacier's edge: a pale blade, inked. */
function spire(ctx: Ctx, x: number, y: number, h: number, ink: string, fill: string): void {
  ctx.fillStyle = mix(fill, '#ffffff', 0.5);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x - h * 0.22, y);
  ctx.lineTo(x - h * 0.05, y - h);
  ctx.lineTo(x + h * 0.1, y - h * 0.62);
  ctx.lineTo(x + h * 0.24, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** A saguaro against the sky: a column and an arm or two raised. */
function saguaro(ctx: Ctx, x: number, y: number, h: number, color: string, seed: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, h * 0.16);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h);
  const arm = (side: number, at: number, up: number) => {
    ctx.moveTo(x, y - h * at);
    ctx.lineTo(x + side * h * 0.28, y - h * at);
    ctx.lineTo(x + side * h * 0.28, y - h * (at + up));
  };
  arm(-1, 0.45, 0.3);
  if (hash(seed * 13 + 5) > 0.35) arm(1, 0.3 + hash(seed) * 0.2, 0.28);
  ctx.stroke();
}

function windmill(ctx: Ctx, x: number, y: number, h: number, ink: string, seed: number): void {
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(x - h * 0.16, y);
  ctx.lineTo(x - h * 0.08, y - h * 0.62);
  ctx.lineTo(x, y - h * 0.72);
  ctx.lineTo(x + h * 0.08, y - h * 0.62);
  ctx.lineTo(x + h * 0.16, y);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.7;
  const a = hash(seed * 7 + 3) * Math.PI;
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const t = a + (k * Math.PI) / 2;
    ctx.moveTo(x, y - h * 0.64);
    ctx.lineTo(x + Math.cos(t) * h * 0.5, y - h * 0.64 + Math.sin(t) * h * 0.5);
  }
  ctx.stroke();
}

function trees(
  ctx: Ctx,
  x: number,
  y: number,
  count: number,
  color: string,
  shape: 'round' | 'cypress' | 'pine',
  seed: number,
): void {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const tx = x + (i - count / 2) * (shape === 'round' ? 4.2 : 2.8) + (hash(seed * 31 + i) - 0.5);
    const h =
      (shape === 'cypress' ? 11 : shape === 'pine' ? 9 : 5) * (0.7 + hash(seed * 7 + i) * 0.6);
    ctx.beginPath();
    if (shape === 'cypress') {
      ctx.ellipse(tx, y - h * 0.5, h * 0.13, h * 0.5, 0, 0, Math.PI * 2);
    } else if (shape === 'pine') {
      ctx.moveTo(tx - h * 0.28, y);
      ctx.lineTo(tx, y - h);
      ctx.lineTo(tx + h * 0.28, y);
    } else {
      ctx.arc(tx, y - h * 0.55, h * 0.5, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

function forestLine(ctx: Ctx, at: (x: number) => number, color: string): void {
  // A wood along the crest: a bumpy dark top, the bumps of tree crowns.
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let x = -8; x <= PANORAMA_W + 8; x += 3) {
    const thick = 0.5 + 0.5 * Math.sin(x * 0.004 + 1.3);
    if (thick < 0.25) continue;
    const r = 2 + hash(Math.floor(x)) * 2.2 * thick;
    ctx.moveTo(x + r, at(x) - r * 0.4);
    ctx.arc(x, at(x) - r * 0.4, r, 0, Math.PI * 2);
  }
  ctx.fill();
}

/** A few walls and red roofs, and a bell tower: a village on its hill. */
function town(ctx: Ctx, x: number, y: number, scale: number, ink: string, look: Look): void {
  const wall = mix(look.hills.near, PAPER, 0.55);
  const roof = mix('#c9573f', look.haze, 0.35);
  for (let i = 0; i < 7; i++) {
    const w = (5 + hash(i * 3 + x) * 4) * scale;
    const h = (4 + hash(i * 5 + x) * 4) * scale;
    const hx = x + (i - 3.5) * 5.2 * scale;
    const base = y + Math.abs(i - 3.5) * 0.8 * scale;
    ctx.fillStyle = wall;
    ctx.fillRect(hx - w / 2, base - h, w, h);
    ctx.fillStyle = roof;
    ctx.beginPath();
    ctx.moveTo(hx - w / 2 - 0.6, base - h);
    ctx.lineTo(hx, base - h - w * 0.32);
    ctx.lineTo(hx + w / 2 + 0.6, base - h);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 0.4;
    ctx.strokeRect(hx - w / 2, base - h, w, h);
  }
  steeple(ctx, x + 2 * scale, y - 2 * scale, scale, ink, look);
}

function steeple(ctx: Ctx, x: number, y: number, scale: number, ink: string, look: Look): void {
  const wall = mix(look.hills.near, PAPER, 0.5);
  ctx.fillStyle = wall;
  ctx.fillRect(x - 2 * scale, y - 13 * scale, 4 * scale, 13 * scale);
  ctx.fillStyle = mix('#5d6a80', look.haze, 0.3);
  ctx.beginPath();
  ctx.moveTo(x - 2.6 * scale, y - 13 * scale);
  ctx.lineTo(x, y - 21 * scale);
  ctx.lineTo(x + 2.6 * scale, y - 13 * scale);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.45;
  ctx.strokeRect(x - 2 * scale, y - 13 * scale, 4 * scale, 13 * scale);
}

function farm(ctx: Ctx, x: number, y: number, h: number, ink: string, look: Look): void {
  ctx.fillStyle = mix('#b8574a', look.haze, 0.35);
  ctx.beginPath();
  ctx.moveTo(x - h, y);
  ctx.lineTo(x - h, y - h * 0.6);
  ctx.lineTo(x - h * 0.2, y - h * 1.2);
  ctx.lineTo(x + h * 0.9, y - h * 1.2);
  ctx.lineTo(x + h * 1.4, y - h * 0.6);
  ctx.lineTo(x + h * 1.4, y);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.4;
  ctx.stroke();
}

function chalet(ctx: Ctx, x: number, y: number, ink: string, look: Look): void {
  ctx.fillStyle = mix('#8a6446', look.haze, 0.3);
  ctx.fillRect(x - 4, y - 4, 8, 4);
  ctx.fillStyle = mix('#5f4a3a', look.haze, 0.3);
  ctx.beginPath();
  ctx.moveTo(x - 5.5, y - 3.6);
  ctx.lineTo(x, y - 7.5);
  ctx.lineTo(x + 5.5, y - 3.6);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.4;
  ctx.strokeRect(x - 4, y - 4, 8, 4);
}

/** `#rrggbb` with an alpha, as a CSS colour. */
function hexAlpha(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/**
 * The paper over the whole picture: the hour's tint, a soft vignette, grain and a few fibres,
 * on white. It is multiplied onto the frame (white leaves a pixel as it is), in the frame's
 * own drawing: a page layer blended over the canvas would cost the browser a blend of the
 * whole screen into a layer of its own on every frame.
 */
export function bakePaper(width: number, height: number, tint?: string): Surface {
  return all(paperSteps(width, height, tint));
}

export function paperSteps(width: number, height: number, tint?: string): StagedBake {
  const [c, ctx] = canvasOf(width, height);
  if (!ctx) return { surface: c, steps: [] };
  const ground = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    if (tint) {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, width, height);
    }
    const r = Math.hypot(width, height) / 2;
    const v = ctx.createRadialGradient(
      width / 2,
      height * 0.45,
      r * 0.45,
      width / 2,
      height * 0.45,
      r,
    );
    v.addColorStop(0, 'rgba(70,52,36,0)');
    v.addColorStop(0.7, 'rgba(70,52,36,0.08)');
    v.addColorStop(1, 'rgba(70,52,36,0.24)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, width, height);
  };
  const fibres = () => {
    // A few long fibres in the paper.
    ctx.strokeStyle = 'rgba(90,74,58,0.06)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let i = 0; i < Math.round((width * height) / 9000); i++) {
      const x = hash(i * 5 + 7001) * width;
      const y = hash(i * 5 + 7002) * height;
      const a = hash(i * 5 + 7003) * Math.PI;
      const len = 4 + hash(i * 5 + 7004) * 10;
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(a) * len * 0.5 + 1,
        y + Math.sin(a) * len * 0.5 - 1,
        x + Math.cos(a) * len,
        y + Math.sin(a) * len,
      );
    }
    ctx.stroke();
  };
  return { surface: c, steps: [ground, () => grain(ctx, width, height, 0.07), fibres] };
}
