import type { PlayEvents } from './engine/session-types';
import type { TrackSample } from './engine/route-track';

/**
 * The ride's highlights for its summary: the line of the road ridden and its profile, the
 * moments that mattered on them (a summit, an attack caught or lost, the ghost passed) and a
 * few pictures taken by themselves at those moments. Kept in memory only: nothing is stored
 * or sent anywhere.
 */

export type MomentKind = 'summit' | 'record' | 'caught' | 'escaped' | 'ghost';

export interface RideMoment {
  kind: MomentKind;
  /** Ride distance, metres. */
  d: number;
}

/** A point of the ride: where on the map (metres east, north), how high, how far into it. */
export interface TracePoint {
  d: number;
  x: number;
  y: number;
  z: number;
}

export interface HighlightShot {
  kind: MomentKind;
  /** The picture, as a small JPEG data URL. */
  url: string;
  /** Ride distance it was taken at, metres. */
  d: number;
}

export interface RideHighlights {
  points: readonly TracePoint[];
  moments: readonly RideMoment[];
  shots: readonly HighlightShot[];
}

/** The ride's line is sampled every this many metres at first; coarser on long rides. */
const STEP_M = 25;
/** Points kept at most: past this every other one goes and the step doubles. */
const MAX_POINTS = 600;
/** Pictures kept at most (the latest ones). */
export const MAX_SHOTS = 6;
/** Two pictures at least this far apart in ride time, seconds: one per moment. */
const SHOT_GAP_S = 45;
/** The line is told to the page every this many new points. */
const EMIT_EVERY = 8;
/** The pictures' width, px: enough for a card in the summary, small in memory. */
const SHOT_W = 480;

/** The moments of a tick worth a mark (and a picture), the most telling first. */
export function momentsOf(play: PlayEvents): MomentKind[] {
  const out: MomentKind[] = [];
  if (play.climbFinished) out.push(play.climbFinished.record ? 'record' : 'summit');
  if (play.attackCaught) out.push('caught');
  if (play.attackEscaped) out.push('escaped');
  if (play.ghostPassed) out.push('ghost');
  return out;
}

/** A moment the rider wants to see again: a picture is taken (not of an attack lost). */
const PICTURED: ReadonlySet<MomentKind> = new Set(['summit', 'record', 'caught', 'ghost']);

export class HighlightRecorder {
  private points: TracePoint[] = [];
  private moments: RideMoment[] = [];
  private shots: HighlightShot[] = [];
  private step = STEP_M;
  private nextAt = 0;
  private lastShotAt = -Infinity;
  private version = 0;
  /** Points added since the line was last told. */
  private pushed = 0;

  constructor(
    /** The picture on screen, or null when there is none to take. */
    private readonly frame: () => Promise<HTMLCanvasElement | null>,
    /** Called with the highlights each time they change. */
    private readonly changed: (highlights: RideHighlights) => void,
  ) {}

  /** A new ride: nothing seen yet. */
  reset(): void {
    this.points = [];
    this.moments = [];
    this.shots = [];
    this.step = STEP_M;
    this.nextAt = 0;
    this.lastShotAt = -Infinity;
    this.version++;
    this.pushed = 0;
    // The summary must not show the last ride's line and pictures with this one.
    this.emit();
  }

  /**
   * The rider is at ride distance `d` (`sample` reads the road there) and `play` happened in
   * this tick, `rideSeconds` into the ride. `picture`: false while the world is not on screen.
   */
  update(
    d: number,
    sample: (d: number) => TrackSample,
    play: PlayEvents,
    rideSeconds: number,
    picture: boolean,
  ): void {
    if (d >= this.nextAt) {
      const s = sample(d);
      this.points.push({ d, x: s.x, y: s.y, z: s.z });
      this.nextAt = d + this.step;
      if (this.points.length > MAX_POINTS) {
        this.points = this.points.filter((_, i) => i % 2 === 0);
        this.step *= 2;
      }
      this.pushed++;
    }
    const kinds = momentsOf(play);
    for (const kind of kinds) this.moments.push({ kind, d });
    const shot = kinds.find((k) => PICTURED.has(k));
    if (shot && picture && rideSeconds - this.lastShotAt >= SHOT_GAP_S) {
      this.lastShotAt = rideSeconds;
      void this.take(shot, d);
    }
    // The line grows a point every few seconds: told every few points, or with a moment.
    if (kinds.length || this.pushed >= EMIT_EVERY) this.emit();
  }

  get highlights(): RideHighlights {
    return { points: [...this.points], moments: [...this.moments], shots: [...this.shots] };
  }

  private async take(kind: MomentKind, d: number): Promise<void> {
    const version = this.version;
    const frame = await this.frame().catch(() => null);
    if (!frame || version !== this.version) return;
    const url = shrink(frame);
    if (!url) return;
    this.shots = [...this.shots, { kind, url, d }].slice(-MAX_SHOTS);
    this.emit();
  }

  private emit(): void {
    this.pushed = 0;
    this.changed(this.highlights);
  }
}

/** The picture at `SHOT_W` px wide as a JPEG data URL; null when the browser will not. */
function shrink(frame: HTMLCanvasElement): string | null {
  try {
    const scale = Math.min(1, SHOT_W / frame.width);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(frame.width * scale));
    out.height = Math.max(1, Math.round(frame.height * scale));
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(frame, 0, 0, out.width, out.height);
    return out.toDataURL('image/jpeg', 0.8);
  } catch {
    return null;
  }
}

/** The ride's line in a box `w` by `h` (north up, the shape kept), as SVG points. Pure. */
export function traceLine(points: readonly TracePoint[], w: number, h: number, pad = 6): string {
  if (points.length < 2) return '';
  const at = traceScale(points, w, h, pad);
  return points.map((p) => at(p).join(',')).join(' ');
}

/** Where ride distance `d` falls on the line drawn by `traceLine` (the nearest point). Pure. */
export function tracePoint(
  points: readonly TracePoint[],
  d: number,
  w: number,
  h: number,
  pad = 6,
): { x: number; y: number } | null {
  if (points.length < 2) return null;
  let best = points[0];
  for (const p of points) if (Math.abs(p.d - d) < Math.abs(best.d - d)) best = p;
  const [x, y] = traceScale(points, w, h, pad)(best);
  return { x, y };
}

function traceScale(points: readonly TracePoint[], w: number, h: number, pad: number) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(1, Math.max(...xs) - minX);
  const spanY = Math.max(1, Math.max(...ys) - minY);
  const k = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY);
  const ox = (w - spanX * k) / 2;
  const oy = (h - spanY * k) / 2;
  return (p: TracePoint): [number, number] => [
    round(ox + (p.x - minX) * k),
    round(h - oy - (p.y - minY) * k),
  ];
}

/** The ride's profile in a box `w` by `h`, as an SVG area path (closed along the bottom). Pure. */
export function profileArea(points: readonly TracePoint[], w: number, h: number): string {
  if (points.length < 2) return '';
  const { x, y } = profileScale(points, w, h);
  const line = points.map((p) => `${round(x(p.d))},${round(y(p.z))}`).join(' L');
  return `M${round(x(points[0].d))},${h} L${line} L${round(x(points[points.length - 1].d))},${h} Z`;
}

/** Where a moment at ride distance `d` stands on the profile drawn by `profileArea`. Pure. */
export function profilePoint(
  points: readonly TracePoint[],
  d: number,
  w: number,
  h: number,
): { x: number; y: number } | null {
  if (points.length < 2) return null;
  const { x, y } = profileScale(points, w, h);
  let i = 1;
  while (i < points.length - 1 && points[i].d < d) i++;
  const a = points[i - 1];
  const b = points[i];
  const t = b.d > a.d ? Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d))) : 0;
  return { x: round(x(d)), y: round(y(a.z + (b.z - a.z) * t)) };
}

function profileScale(points: readonly TracePoint[], w: number, h: number) {
  const d0 = points[0].d;
  const span = Math.max(1, points[points.length - 1].d - d0);
  const zs = points.map((p) => p.z);
  const low = Math.min(...zs);
  // A flat ride is not drawn as a wall: at least 40 m of height on the scale.
  const rise = Math.max(40, Math.max(...zs) - low);
  return {
    x: (d: number) => ((d - d0) / span) * w,
    y: (z: number) => h - 4 - ((z - low) / rise) * (h - 10),
  };
}

const round = (v: number) => Math.round(v * 10) / 10;
