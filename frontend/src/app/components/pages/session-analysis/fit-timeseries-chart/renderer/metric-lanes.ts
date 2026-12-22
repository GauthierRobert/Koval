import { getCadBlockFromValue, getCadFromRecord } from '../fit-timeseries-chart.utils';
import { HoverContext, hoverCadence, hoverHR, hoverSpeed } from '../fit-timeseries-chart-tooltip';
import {
  drawGrid,
  drawLaneTitle,
  drawYLabels,
  niceCeil,
  niceTicks,
} from '../fit-timeseries-chart-axes';
import { RenderInput, usePlannedBlocks, useZoneBlocks } from './render-types';
import {
  clipPlot,
  drawAxisSpine,
  drawBlockBounds,
  drawCrosshair,
  drawDot,
  initCanvas,
  viewWindow,
} from './canvas-frame';
import {
  AreaFill,
  DIM_RGB,
  drawSteppedBlockLine,
  drawSteppedLine,
  fillPolyline,
  robustMax,
} from './series';
import { cssToRgb } from '../../../../../utils/css-rgb.util';

export function drawSpeed(
  canvas: HTMLCanvasElement | null | undefined,
  input: RenderInput,
  hoverCtx: HoverContext | null,
): void {
  const s = initCanvas(canvas, input.records, viewWindow(input));
  if (!s) return;
  const { ctx, H, xOf, xOfT, mT, mB } = s;
  const records = input.records;
  const t0 = records[0].timestamp;
  const chartH = H - mT - mB;
  const top = mT,
    bottom = mT + chartH;
  const color = input.theme.speed;
  const fillRgb = cssToRgb(color) ?? DIM_RGB;
  const fill: AreaFill = { rgb: fillRgb, top, bottom };

  const sp = records.map((r) => (r.speed || 0) * 3.6);
  const maxS = niceCeil(Math.max(robustMax(sp), 1), 3);
  const yOf = (v: number) => top + chartH * (1 - Math.min(v, maxS * 1.02) / maxS);
  const ticks = niceTicks(0, maxS, 3);
  drawGrid(s, ticks, yOf, input.theme);

  clipPlot(s);

  if (useZoneBlocks(input)) {
    drawSteppedLine(
      ctx,
      xOf,
      yOf,
      input.zoneBlocks.map((b) => ({
        s: b.startIndex,
        e: b.endIndex,
        v: b.avgSpeed,
      })),
      color,
      fill,
    );
  } else if (usePlannedBlocks(input)) {
    drawSteppedBlockLine(
      ctx,
      xOfT,
      yOf,
      input.blockSummaries.map((b) => ({
        dur: b.durationSeconds,
        v:
          b.distanceMeters && b.durationSeconds > 0
            ? (b.distanceMeters / b.durationSeconds) * 3.6
            : 0,
      })),
      color,
      fill,
    );
  } else {
    const ds = input.downsampled;
    const pts: Array<{ x: number; y: number }> = [];
    ds.forEach((r) => {
      const v = (r.speed || 0) * 3.6;
      pts.push({ x: xOfT(r.timestamp - t0), y: yOf(v) });
    });
    if (pts.length >= 2) {
      fillPolyline(ctx, pts, fill);
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  drawBlockBounds(ctx, input, xOfT, top, bottom);

  if (input.hoverIdx !== null && hoverCtx) {
    const hx = xOf(input.hoverIdx);
    drawCrosshair(ctx, input.theme, input.hoverIdx, hx, top, bottom);
    const v = hoverSpeed(hoverCtx, input.hoverIdx, t0);
    drawDot(ctx, input.theme, hx, yOf(v), color);
  }

  ctx.restore();

  drawYLabels(s, ticks, yOf, (v) => String(Math.round(v)), input.theme);
  drawLaneTitle(s, input.labels.speed, 'km/h', color, input.theme);

  drawAxisSpine(ctx, s, input.theme);
}

export function drawHR(
  canvas: HTMLCanvasElement | null | undefined,
  input: RenderInput,
  hoverCtx: HoverContext | null,
): void {
  const s = initCanvas(canvas, input.records, viewWindow(input));
  if (!s) return;
  const { ctx, H, xOf, xOfT, mT, mB } = s;
  const records = input.records;
  const t0 = records[0].timestamp;
  const chartH = H - mT - mB;
  const top = mT,
    bottom = mT + chartH;
  const color = input.theme.hr;
  const fillRgb = cssToRgb(color) ?? DIM_RGB;
  const fill: AreaFill = { rgb: fillRgb, top, bottom };

  const hrs = records.map((r) => r.heartRate).filter((v) => v > 0);
  const hrLo = hrs.length ? Math.min(...hrs) : 100;
  const hrHi = hrs.length ? Math.max(...hrs) : 200;
  const minHR = Math.max(40, Math.floor((hrLo - 5) / 10) * 10);
  const maxHR = Math.max(Math.ceil((hrHi + 5) / 10) * 10, minHR + 30);
  const yOf = (hr: number) => top + chartH * (1 - (Math.max(hr, minHR) - minHR) / (maxHR - minHR));
  const ticks = niceTicks(minHR, maxHR, 4);
  drawGrid(s, ticks, yOf, input.theme);

  clipPlot(s);

  if (useZoneBlocks(input)) {
    drawSteppedLine(
      ctx,
      xOf,
      yOf,
      input.zoneBlocks.map((b) => ({
        s: b.startIndex,
        e: b.endIndex,
        v: b.avgHR,
      })),
      color,
      fill,
    );
  } else if (usePlannedBlocks(input)) {
    drawSteppedBlockLine(
      ctx,
      xOfT,
      yOf,
      input.blockSummaries.map((b) => ({
        dur: b.durationSeconds,
        v: b.actualHR,
      })),
      color,
      fill,
    );
  } else {
    const ds = input.downsampled;
    const pts: Array<{ x: number; y: number }> = [];
    ds.forEach((r) => {
      if (!r.heartRate) return;
      pts.push({ x: xOfT(r.timestamp - t0), y: yOf(r.heartRate) });
    });
    fillPolyline(ctx, pts, fill);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawBlockBounds(ctx, input, xOfT, top, bottom);

  if (input.hoverIdx !== null && hoverCtx) {
    const hx = xOf(input.hoverIdx);
    drawCrosshair(ctx, input.theme, input.hoverIdx, hx, top, bottom);
    const hr = hoverHR(hoverCtx, input.hoverIdx, t0);
    if (hr) drawDot(ctx, input.theme, hx, yOf(hr), color);
  }

  ctx.restore();

  drawYLabels(s, ticks, yOf, (v) => String(Math.round(v)), input.theme);
  drawLaneTitle(s, input.labels.heartRate, 'bpm', color, input.theme);

  drawAxisSpine(ctx, s, input.theme);
}

export function drawCadence(
  canvas: HTMLCanvasElement | null | undefined,
  input: RenderInput,
  hoverCtx: HoverContext | null,
): void {
  const s = initCanvas(canvas, input.records, viewWindow(input));
  if (!s) return;
  const { ctx, H, xOf, xOfT, mT, mB } = s;
  const records = input.records;
  const t0 = records[0].timestamp;
  const chartH = H - mT - mB;
  const top = mT,
    bottom = mT + chartH;
  const color = input.theme.cadence;
  const fillRgb = cssToRgb(color) ?? DIM_RGB;
  const fill: AreaFill = { rgb: fillRgb, top, bottom };

  const cads = records.map((r) => getCadFromRecord(r, input.sportType)).filter((v) => v > 0);
  const minCad = input.sportType === 'RUNNING' ? 140 : 40;
  const maxCad = cads.length ? Math.max(Math.max(...cads) * 1.05, minCad + 20) : 120;
  const yOf = (c: number) =>
    top + chartH * (1 - (Math.max(c, minCad) - minCad) / (maxCad - minCad));
  const ticks = niceTicks(minCad, maxCad, 3);
  drawGrid(s, ticks, yOf, input.theme);

  clipPlot(s);

  if (useZoneBlocks(input)) {
    drawSteppedLine(
      ctx,
      xOf,
      yOf,
      input.zoneBlocks.map((b) => ({
        s: b.startIndex,
        e: b.endIndex,
        v: getCadBlockFromValue(b.avgCadence, input.sportType),
      })),
      color,
      fill,
    );
  } else if (usePlannedBlocks(input)) {
    drawSteppedBlockLine(
      ctx,
      xOfT,
      yOf,
      input.blockSummaries.map((b) => ({
        dur: b.durationSeconds,
        v: getCadBlockFromValue(b.actualCadence, input.sportType),
      })),
      color,
      fill,
    );
  } else {
    const ds = input.downsampled;
    const pts: Array<{ x: number; y: number }> = [];
    ds.forEach((r) => {
      if (!r.cadence) return;
      const c = getCadFromRecord(r, input.sportType);
      pts.push({ x: xOfT(r.timestamp - t0), y: yOf(c) });
    });
    fillPolyline(ctx, pts, fill);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawBlockBounds(ctx, input, xOfT, top, bottom);

  if (input.hoverIdx !== null && hoverCtx) {
    const hx = xOf(input.hoverIdx);
    drawCrosshair(ctx, input.theme, input.hoverIdx, hx, top, bottom);
    const c = hoverCadence(hoverCtx, input.hoverIdx, t0);
    if (c) drawDot(ctx, input.theme, hx, yOf(c), color);
  }

  ctx.restore();

  drawYLabels(s, ticks, yOf, (v) => String(Math.round(v)), input.theme);
  drawLaneTitle(
    s,
    input.labels.cadence,
    input.sportType === 'RUNNING' ? 'spm' : 'rpm',
    color,
    input.theme,
  );

  drawAxisSpine(ctx, s, input.theme);
}
