import { ThemeColors } from './fit-timeseries-chart.utils';

/** Canvas font for tick labels and lane titles (the canvas can't read CSS variables). */
export const AXIS_FONT = '500 12px Archivo, system-ui, -apple-system, "Segoe UI", sans-serif';
export const TITLE_FONT = '600 12px Archivo, system-ui, -apple-system, "Segoe UI", sans-serif';

/** Room above each lane's plot for its title, so the title never covers the data. */
export const LANE_TOP_MARGIN = 18;

/** A step of 1, 2, 2.5 or 5 × 10ⁿ giving about `target` intervals over `span`. */
export function niceStep(span: number, target = 4): number {
  if (!Number.isFinite(span) || span <= 0) return 1;
  const raw = span / Math.max(1, target);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const nice = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return nice * mag;
}

/** Round values between `min` and `max` (both included when they fall on a step). */
export function niceTicks(min: number, max: number, target = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return [min];
  const step = niceStep(max - min, target);
  const out: number[] = [];
  const first = Math.ceil(min / step - 1e-9) * step;
  for (let v = first; v <= max + step * 1e-6; v += step) {
    out.push(Math.round(v * 1000) / 1000 + 0);
  }
  return out;
}

/** Smallest round value at or above `max`, so the top of a scale lands on a gridline. */
export function niceCeil(max: number, target = 4): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const step = niceStep(max, target);
  return Math.ceil(max / step - 1e-9) * step;
}

interface LaneFrame {
  ctx: CanvasRenderingContext2D;
  W: number;
  mL: number;
  mR: number;
  mT: number;
}

/** Faint horizontal gridlines at each tick (drawn under the data). */
export function drawGrid(
  s: LaneFrame,
  ticks: number[],
  yOf: (v: number) => number,
  theme: ThemeColors,
): void {
  const { ctx, W, mL, mR } = s;
  ctx.save();
  ctx.strokeStyle = theme.gridAlpha12;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const t of ticks) {
    const y = Math.round(yOf(t)) + 0.5;
    ctx.moveTo(mL, y);
    ctx.lineTo(W - mR, y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Tick labels in the left margin, vertically centred on their gridline. */
export function drawYLabels(
  s: LaneFrame,
  ticks: number[],
  yOf: (v: number) => number,
  format: (v: number) => string,
  theme: ThemeColors,
): void {
  const { ctx, mL } = s;
  ctx.save();
  ctx.fillStyle = theme.textAlpha40;
  ctx.font = AXIS_FONT;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const t of ticks) ctx.fillText(format(t), mL - 6, yOf(t));
  ctx.restore();
}

/** Lane name with a colour dot, in the strip above the plot: "● Heart rate · bpm". */
export function drawLaneTitle(
  s: LaneFrame,
  title: string,
  unit: string,
  color: string,
  theme: ThemeColors,
): void {
  const { ctx, mL, mT } = s;
  const y = mT / 2 + 1;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(mL + 3, y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = TITLE_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.textAlpha40.replace(/[\d.]+\)$/, '0.85)');
  ctx.fillText(title, mL + 11, y);
  if (unit) {
    const w = ctx.measureText(title).width;
    ctx.font = AXIS_FONT;
    ctx.fillStyle = theme.textAlpha40;
    ctx.fillText(`· ${unit}`, mL + 15 + w, y);
  }
  ctx.restore();
}
