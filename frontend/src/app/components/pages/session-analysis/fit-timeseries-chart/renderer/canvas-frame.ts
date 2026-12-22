import { FitRecord } from '../../../../../services/metrics.service';
import { marginsForWidth } from '../fit-timeseries-chart.utils';
import { LANE_TOP_MARGIN } from '../fit-timeseries-chart-axes';
import { RenderInput } from './render-types';
import { ThemeColors } from '../fit-timeseries-chart-theme';

export interface CanvasFrame {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  cW: number;
  xOf: (i: number) => number;
  xOfT: (sec: number) => number;
  mT: number;
  mB: number;
  mL: number;
  mR: number;
}

/** Resolve the visible [startSec, endSec] window, defaulting to the full session. */
export function viewWindow(input: RenderInput): { startSec: number; endSec: number } {
  const records = input.records;
  const t0 = records[0].timestamp;
  const full = records[records.length - 1].timestamp - t0 || records.length;
  return {
    startSec: input.viewStartSec ?? 0,
    endSec: input.viewEndSec ?? full,
  };
}

export function initCanvas(
  canvas: HTMLCanvasElement | null | undefined,
  records: FitRecord[],
  view: { startSec: number; endSec: number } | null,
): CanvasFrame | null {
  if (!canvas) return null;
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.offsetWidth || 600;
  const H = canvas.offsetHeight || 100;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!records.length) return null;

  const { mL, mR } = marginsForWidth(W);
  const mT = LANE_TOP_MARGIN,
    mB = 4;
  const cW = W - mL - mR;
  const t0 = records[0].timestamp;
  const n = records.length;
  const fullSec = records[n - 1].timestamp - t0 || n;
  const vStart = view ? view.startSec : 0;
  const vEnd = view ? view.endSec : fullSec;
  const span = vEnd - vStart || fullSec;
  const xOf = (i: number) => mL + ((records[i].timestamp - t0 - vStart) / span) * cW;
  const xOfT = (sec: number) => mL + ((sec - vStart) / span) * cW;
  return { ctx, W, H, cW, xOf, xOfT, mT, mB, mL, mR };
}

/** Clip subsequent drawing to the plot region so zoomed-out content doesn't
 * bleed over the Y-axis labels in the left margin or past the right edge. */
export function clipPlot(s: {
  ctx: CanvasRenderingContext2D;
  H: number;
  cW: number;
  mL: number;
}): void {
  s.ctx.save();
  s.ctx.beginPath();
  s.ctx.rect(s.mL, 0, s.cW, s.H);
  s.ctx.clip();
}

/** Draws just the left vertical (Y) axis spine on each sub-canvas. We don't
 * draw the bottom horizontal here: time ticks live in their own xAxis canvas
 * below the stack, so a per-chart bottom line would duplicate it. */
export function drawAxisSpine(
  ctx: CanvasRenderingContext2D,
  s: { H: number; mT: number; mB: number; mL: number },
  theme: ThemeColors,
): void {
  const top = s.mT;
  const bottom = s.H - s.mB;
  ctx.save();
  ctx.strokeStyle = theme.gridStrong;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(s.mL, top);
  ctx.lineTo(s.mL, bottom);
  ctx.stroke();
  ctx.restore();
}

export function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  theme: ThemeColors,
  hoverIdx: number | null,
  x: number,
  top: number,
  bottom: number,
): void {
  if (hoverIdx === null) return;
  ctx.save();
  ctx.strokeStyle = theme.crosshair;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x, bottom);
  ctx.stroke();
  ctx.restore();
}

export function drawDot(
  ctx: CanvasRenderingContext2D,
  theme: ThemeColors,
  x: number,
  y: number,
  color: string,
): void {
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = theme.dotStroke;
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawBlockBounds(
  ctx: CanvasRenderingContext2D,
  input: RenderInput,
  xOfT: (s: number) => number,
  top: number,
  bottom: number,
): void {
  if (!input.blockSummaries.length || input.showBlocks) return;
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = input.theme.grid;
  ctx.lineWidth = 1;
  let acc = 0;
  for (let i = 0; i < input.blockSummaries.length - 1; i++) {
    acc += input.blockSummaries[i].durationSeconds;
    const x = xOfT(acc);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
  }
  ctx.restore();
}
