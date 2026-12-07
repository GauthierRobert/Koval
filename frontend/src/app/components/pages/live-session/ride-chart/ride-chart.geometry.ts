import { WorkoutBlock } from '../../../../models/training.model';
import { LiveMetrics } from '../../../../services/sensor-fusion.util';
import { ExtendedBlock, targetPercentAt } from '../../../../services/workout-session.util';
import { intensityToColor } from '../../../../services/zone-classification.service';

/** SVG user space: the chart is stretched to its host (preserveAspectRatio="none"). */
export const VIEW_W = 1000;
export const VIEW_H = 100;

/** Seconds an upcoming open-ended block is drawn as. */
export const OPEN_BLOCK_PREVIEW_S = 300;
/** Room kept right of the cursor so it never sits on the edge. */
export const CURSOR_LEAD_S = 30;
export const FREE_WINDOW_MAX_S = 20 * 60;
export const FREE_WINDOW_MIN_S = 10 * 60;
export const MAX_POWER_POINTS = 600;
export const SMOOTHING_S = 3;
/** Height of the neutral band drawn for blocks without a target, as a share of the chart. */
const NO_TARGET_BAND = 0.08;
const HEADROOM = 1.12;
/** Gridline spacing, in multiples of the y step (50 W or 10 %). */
const GRID_MULTIPLES = [1, 2, 3, 4, 5, 10, 20, 40];

export interface RideChartInput {
  blocks: WorkoutBlock[];
  history: LiveMetrics[];
  elapsed: number;
  currentBlockIndex: number;
  blockElapsed: number;
  ftp: number | null;
  intensityPercent: number;
}

export interface BlockShape {
  points: string;
  /** Zone colour, or null for a block without a target (neutral band). */
  color: string | null;
}

export interface GridLine {
  y: number;
  /** Position from the top, in % of the chart height (for HTML labels). */
  top: number;
  label: string;
}

export interface RideChartGeometry {
  free: boolean;
  unit: 'W' | '%';
  blocks: BlockShape[];
  powerLine: string;
  /** Area under the power line (free ride only). */
  powerArea: string;
  grid: GridLine[];
  /** Cursor position in viewBox units and in % of the width. */
  cursorX: number;
  cursorLeft: number;
  /** Dot position in % of the height, null when no power is drawn. */
  dotTop: number | null;
  currentPower: number | null;
  currentTarget: number | null;
}

export interface TimedBlock {
  block: WorkoutBlock;
  start: number;
  width: number;
}

/**
 * Lays the workout out in seconds. Blocks before the current one share the time actually spent
 * before it (open-ended ones get the remainder, then everything is scaled to fit), so the profile
 * stays aligned with the recorded power even after skips or open-ended blocks.
 */
export function layoutBlocks(
  blocks: WorkoutBlock[],
  currentIndex: number,
  blockElapsed: number,
  elapsed: number,
): TimedBlock[] {
  const current = Math.min(Math.max(currentIndex, 0), blocks.length);
  const currentStart = Math.max(0, elapsed - blockElapsed);
  const past = blocks.slice(0, current).map((b) => b.durationSeconds ?? 0);
  const fixedSum = past.reduce((a, b) => a + b, 0);
  const openCount = past.filter((d) => d === 0).length;
  const openShare = openCount ? Math.max(0, currentStart - fixedSum) / openCount : 0;
  const pastWidths = past.map((d) => (d === 0 ? openShare : d));
  const pastSum = pastWidths.reduce((a, b) => a + b, 0);
  const scale = pastSum > 0 ? currentStart / pastSum : 0;

  let t = 0;
  return blocks.map((block, i) => {
    const nominal = block.durationSeconds ?? 0;
    let width: number;
    if (i < current) width = pastWidths[i] * scale;
    else if (i === current) width = nominal === 0 ? blockElapsed : Math.max(nominal, blockElapsed);
    else width = nominal === 0 ? OPEN_BLOCK_PREVIEW_S : nominal;
    const timed = { block, start: t, width };
    t += width;
    return timed;
  });
}

/** Total seconds on the x axis of a structured workout. */
export function workoutSpan(timed: TimedBlock[], elapsed: number): number {
  const sum = timed.reduce((a, b) => a + b.width, 0);
  return Math.max(sum, elapsed + CURSOR_LEAD_S);
}

/** Visible time range of a free ride: the last 20 min, at least 10 min wide. */
export function freeRideWindow(elapsed: number): { start: number; end: number } {
  return {
    start: Math.max(0, elapsed - FREE_WINDOW_MAX_S),
    end: Math.max(FREE_WINDOW_MIN_S, elapsed),
  };
}

/** Trailing moving average (each value averages itself and the `window - 1` previous ones). */
export function smoothPower(power: number[], window = SMOOTHING_S): number[] {
  const out = new Array<number>(power.length);
  let sum = 0;
  for (let i = 0; i < power.length; i++) {
    sum += power[i];
    if (i >= window) sum -= power[i - window];
    out[i] = sum / Math.min(i + 1, window);
  }
  return out;
}

export interface PowerPoint {
  /** Seconds from the start of the ride. */
  t: number;
  value: number;
}

/** Bucket average down to at most `max` points; `offset` is the time of `values[0]`. */
export function downsample(values: number[], max = MAX_POWER_POINTS, offset = 0): PowerPoint[] {
  if (values.length <= max) return values.map((value, i) => ({ t: offset + i, value }));
  const size = values.length / max;
  const points: PowerPoint[] = [];
  for (let b = 0; b < max; b++) {
    const from = Math.floor(b * size);
    const to = Math.floor((b + 1) * size);
    let sum = 0;
    for (let i = from; i < to; i++) sum += values[i];
    points.push({ t: offset + (from + to - 1) / 2, value: sum / (to - from) });
  }
  return points;
}

/** Top of the y axis: max value × 1.12, rounded up to a multiple of `step` (at least 2 steps). */
export function niceMax(maxValue: number, step: number): number {
  return Math.max(2 * step, Math.ceil((maxValue * HEADROOM) / step) * step);
}

/** Up to 4 labelled gridlines on round values below `yMax`. */
export function gridLines(yMax: number, step: number, unit: 'W' | '%'): GridLine[] {
  const multiple = GRID_MULTIPLES.find((m) => Math.ceil(yMax / (m * step)) - 1 <= 4) ?? 10;
  const gridStep = multiple * step;
  const lines: GridLine[] = [];
  for (let v = gridStep; v < yMax; v += gridStep) {
    const y = VIEW_H - (v / yMax) * VIEW_H;
    lines.push({ y, top: (y / VIEW_H) * 100, label: `${v} ${unit}` });
  }
  return lines;
}

/** Target of a block at a few key instants (start, end of the ramp, end), as % of threshold. */
function targetSamples(t: TimedBlock): { f: number; pct: number }[] | null {
  const block = t.block as ExtendedBlock;
  const own = block.durationSeconds || t.width;
  const nominal = own - (block.extendedSeconds ?? 0);
  const fractions = [0, 1];
  if (nominal > 0 && nominal < own) fractions.splice(1, 0, nominal / own);
  const samples: { f: number; pct: number }[] = [];
  for (const f of fractions) {
    const pct = targetPercentAt(block, f * own);
    if (pct === null) return null;
    samples.push({ f, pct });
  }
  return samples;
}

/** Filled polygon of one block: stepped, sloped for ramps, a low band without target. */
export function blockPolygon(
  t: TimedBlock,
  x: (s: number) => number,
  y: (v: number) => number,
  toValue: (pct: number) => number,
): BlockShape & { maxValue: number } {
  const x0 = x(t.start);
  const x1 = x(t.start + t.width);
  const samples = targetSamples(t);
  if (!samples) {
    const top = VIEW_H * (1 - NO_TARGET_BAND);
    return {
      points: pts([x0, VIEW_H], [x0, top], [x1, top], [x1, VIEW_H]),
      color: null,
      maxValue: 0,
    };
  }
  const values = samples.map((s) => toValue(s.pct));
  const tops = samples.map((s, i): [number, number] => [x0 + s.f * (x1 - x0), y(values[i])]);
  const meanPct = samples.reduce((a, s) => a + s.pct, 0) / samples.length;
  return {
    points: pts([x0, VIEW_H], ...tops, [x1, VIEW_H]),
    color: intensityToColor(meanPct, 'CYCLING'),
    maxValue: Math.max(...values),
  };
}

function pts(...points: [number, number][]): string {
  return points.map(([px, py]) => `${round(px)},${round(py)}`).join(' ');
}

function round(v: number): number {
  return Math.round(v * 10) / 10;
}

function linePath(points: [number, number][]): string {
  return points.map(([px, py], i) => `${i ? 'L' : 'M'}${round(px)} ${round(py)}`).join('');
}

export function hasTargets(blocks: WorkoutBlock[]): boolean {
  return blocks.some((b) => targetPercentAt(b, 0) !== null);
}

/** Everything the chart draws, in viewBox units. */
export function buildRideChart(input: RideChartInput): RideChartGeometry {
  const { blocks, history, elapsed, ftp } = input;
  const free = !hasTargets(blocks);
  const unit: 'W' | '%' = free || ftp ? 'W' : '%';
  const scale = input.intensityPercent / 100;
  const toValue = (pct: number) => (ftp ? (pct * scale * ftp) / 100 : pct * scale);

  const timed = free
    ? []
    : layoutBlocks(blocks, input.currentBlockIndex, input.blockElapsed, elapsed);
  const range = free ? freeRideWindow(elapsed) : { start: 0, end: workoutSpan(timed, elapsed) };
  const span = Math.max(1, range.end - range.start);
  const x = (s: number) => ((s - range.start) / span) * VIEW_W;

  const drawPower = free || !!ftp;
  const firstSample = Math.max(0, Math.floor(range.start) - (SMOOTHING_S - 1));
  const raw = drawPower ? history.slice(firstSample).map((m) => m.power || 0) : [];
  const skip = Math.floor(range.start) - firstSample;
  const smoothed = smoothPower(raw).slice(Math.max(0, skip));
  const power = downsample(smoothed, MAX_POWER_POINTS, firstSample + Math.max(0, skip));
  const currentPower = smoothed.length ? Math.round(smoothed[smoothed.length - 1]) : null;

  // y depends on the block tops, which need y: measure first with a unit scale.
  const shapesAt = (yMax: number) =>
    timed.map((t) => blockPolygon(t, x, (v) => VIEW_H - (v / yMax) * VIEW_H, toValue));
  const maxTarget = Math.max(0, ...shapesAt(1).map((s) => s.maxValue));
  const maxPower = Math.max(0, ...power.map((p) => p.value));
  const step = unit === 'W' ? 50 : 10;
  const yMax = niceMax(Math.max(maxTarget, maxPower), step);
  const y = (v: number) => VIEW_H - (Math.min(v, yMax) / yMax) * VIEW_H;

  const line = power.map((p): [number, number] => [x(p.t), y(p.value)]);
  const powerLine = line.length > 1 ? linePath(line) : '';
  const powerArea =
    free && line.length > 1
      ? `${powerLine}L${round(line[line.length - 1][0])} ${VIEW_H}L${round(line[0][0])} ${VIEW_H}Z`
      : '';

  const cursorX = Math.min(VIEW_W, Math.max(0, x(elapsed)));
  const block = free ? undefined : blocks[input.currentBlockIndex];
  const targetPct = block ? targetPercentAt(block, input.blockElapsed) : null;

  return {
    free,
    unit,
    blocks: shapesAt(yMax).map(({ points, color }) => ({ points, color })),
    powerLine,
    powerArea,
    grid: gridLines(yMax, step, unit),
    cursorX,
    cursorLeft: (cursorX / VIEW_W) * 100,
    dotTop: drawPower && currentPower !== null ? (y(currentPower) / VIEW_H) * 100 : null,
    currentPower: drawPower ? currentPower : null,
    currentTarget: targetPct === null ? null : Math.round(toValue(targetPct)),
  };
}
