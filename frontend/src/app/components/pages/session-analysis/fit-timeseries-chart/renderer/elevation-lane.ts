import { drawGrid, drawLaneTitle, drawYLabels, niceTicks } from '../fit-timeseries-chart-axes';
import { RenderInput } from './render-types';
import {
  clipPlot,
  drawAxisSpine,
  drawCrosshair,
  drawDot,
  initCanvas,
  viewWindow,
} from './canvas-frame';

export function drawElevation(
  canvas: HTMLCanvasElement | null | undefined,
  input: RenderInput,
): void {
  const s = initCanvas(canvas, input.records, viewWindow(input));
  if (!s) return;
  const { ctx, H, xOf, xOfT, mT, mB, mL } = s;
  const chartH = H - mT - mB;
  const top = mT,
    bottom = mT + chartH;
  const records = input.records;

  const ds = input.downsampled;
  const t0 = records[0].timestamp;
  const elevs = records.filter((r) => r.elevation != null).map((r) => r.elevation!);
  if (elevs.length < 2) return;
  const minE = Math.min(...elevs) - 5;
  const maxE = Math.max(...elevs) + 5;
  const range = maxE - minE || 1;
  const yOf = (e: number) => top + chartH * (1 - (e - minE) / range);
  const ticks = niceTicks(minE, maxE, 3);
  drawGrid(s, ticks, yOf, input.theme);

  clipPlot(s);

  ctx.beginPath();
  let started = false;
  let lastX = mL;
  ds.forEach((r) => {
    if (r.elevation == null) return;
    const x = xOfT(r.timestamp - t0);
    if (!started) {
      ctx.moveTo(x, bottom);
      ctx.lineTo(x, yOf(r.elevation));
      started = true;
    } else ctx.lineTo(x, yOf(r.elevation));
    lastX = x;
  });
  if (started) {
    ctx.lineTo(lastX, bottom);
    ctx.closePath();
    ctx.fillStyle = 'rgba(76,175,80,0.18)';
    ctx.fill();
  }

  ctx.beginPath();
  let first = true;
  ds.forEach((r) => {
    if (r.elevation == null) return;
    const x = xOfT(r.timestamp - t0);
    if (first) {
      ctx.moveTo(x, yOf(r.elevation));
      first = false;
    } else ctx.lineTo(x, yOf(r.elevation));
  });
  ctx.strokeStyle = 'rgba(76,175,80,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (input.hoverIdx !== null) {
    const hx = xOf(input.hoverIdx);
    drawCrosshair(ctx, input.theme, input.hoverIdx, hx, top, bottom);
    const e = records[input.hoverIdx].elevation;
    if (e != null) drawDot(ctx, input.theme, hx, yOf(e), '#4caf50');
  }

  ctx.restore();

  drawYLabels(s, ticks, yOf, (v) => String(Math.round(v)), input.theme);
  drawLaneTitle(s, input.labels.elevation, 'm', '#4caf50', input.theme);

  drawAxisSpine(ctx, s);
}
