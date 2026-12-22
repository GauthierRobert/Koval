/**
 * The light moves on during a long ride: a morning turns to day, the day to its golden
 * hour, the golden hour to dusk. Overcast and dusk stay as they are. Pure: no canvas.
 *
 * The change comes in a few small steps over several minutes. Each step is a new light the
 * renderer takes softly (see `SketchRenderer.setLight`): its sky and hills are painted a
 * step at a time and faded in, its drawings inked again as they are needed, the old ones
 * standing in meanwhile. So a step costs about what crossing into a new region costs.
 */
import type { Ambiance } from '../maps/ambiance';
import { LIGHTS, Light, mixColor } from './sketch-looks';

/** What each light turns into, and after how long of riding under it, minutes. */
const NEXT: Partial<Record<Ambiance, { to: Ambiance; holdMin: number }>> = {
  morning: { to: 'day', holdMin: 35 },
  day: { to: 'golden', holdMin: 70 },
  golden: { to: 'dusk', holdMin: 35 },
};
/** One light becomes the next over this long, minutes, in this many steps. */
export const TURN_MIN = 10;
export const TURN_STEPS = 6;

export interface Daylight {
  /** Names the light: equal keys, equal light. */
  key: string;
  light: Light;
}

/** The light `rideS` seconds into a ride that started under `start`. */
export function daylightAt(start: Ambiance, rideS: number): Daylight {
  let from = start;
  let left = Math.max(0, rideS) / 60;
  for (;;) {
    const next = NEXT[from];
    if (!next || left < next.holdMin) return { key: from, light: LIGHTS[from] };
    left -= next.holdMin;
    if (left < TURN_MIN) {
      const step = Math.floor((left / TURN_MIN) * TURN_STEPS) + 1;
      if (step >= TURN_STEPS) return { key: next.to, light: LIGHTS[next.to] };
      return {
        key: `${from}>${next.to}@${step}`,
        light: mixLight(LIGHTS[from], LIGHTS[next.to], step / TURN_STEPS),
      };
    }
    left -= TURN_MIN;
    from = next.to;
  }
}

/** A light `t` of the way from `a` to `b`. */
export function mixLight(a: Light, b: Light, t: number): Light {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const m = (x: string, y: string) => mixColor(x, y, t);
  const n = (x: number, y: number) => x + (y - x) * t;
  const sun =
    a.sun && b.sun ? { x: n(a.sun.x, b.sun.x), y: n(a.sun.y, b.sun.y) } : t < 0.5 ? a.sun : b.sun;
  const paper =
    a.paper || b.paper
      ? mixRgba(a.paper ?? transparentOf(b.paper!), b.paper ?? transparentOf(a.paper!), t)
      : undefined;
  return {
    sky: [m(a.sky[0], b.sky[0]), m(a.sky[1], b.sky[1]), m(a.sky[2], b.sky[2])],
    sun,
    sunColor: m(a.sunColor, b.sunColor),
    glow: mixRgba(a.glow, b.glow, t),
    clouds: Math.round(n(a.clouds, b.clouds)),
    tint: m(a.tint, b.tint),
    tintAmount: n(a.tintAmount, b.tintAmount),
    cloudTint: m(a.cloudTint, b.cloudTint),
    paper,
    lamps: t < 0.5 ? a.lamps : b.lamps,
  };
}

type Rgba = [number, number, number, number];

function parseRgba(css: string): Rgba {
  const p = /rgba?\(([^)]*)\)/.exec(css);
  if (!p) return [0, 0, 0, 0];
  const [r, g, b, alpha] = p[1].split(',').map((v) => Number.parseFloat(v));
  return [r, g, b, Number.isFinite(alpha) ? alpha : 1];
}

/** The same colour, seen through: what a light without paper mixes from. */
function transparentOf(css: string): string {
  const [r, g, b] = parseRgba(css);
  return `rgba(${r},${g},${b},0)`;
}

/** Two CSS `rgba()` colours mixed. */
export function mixRgba(a: string, b: string, t: number): string {
  const x = parseRgba(a);
  const y = parseRgba(b);
  const c = (i: number) => Math.round(x[i] + (y[i] - x[i]) * t);
  const alpha = Math.round((x[3] + (y[3] - x[3]) * t) * 1000) / 1000;
  return `rgba(${c(0)},${c(1)},${c(2)},${alpha})`;
}
