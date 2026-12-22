import { speedToPlotValue } from '../fit-timeseries-chart.utils';
import { hoverPrimaryValue } from '../fit-timeseries-chart-tooltip';
import {
  AXIS_FONT,
  drawGrid,
  drawLaneTitle,
  drawYLabels,
  niceCeil,
  niceTicks,
} from '../fit-timeseries-chart-axes';
import {
  isCycling,
  isSwimming,
  RenderInput,
  usePlannedBlocks,
  useZoneBlocks,
} from './render-types';
import {
  clipPlot,
  drawAxisSpine,
  drawBlockBounds,
  drawCrosshair,
  drawDot,
  initCanvas,
  viewWindow,
} from './canvas-frame';
import { DIM_RGB, robustMax } from './series';
import { buildHoverContext } from './hover-context';
import { withAlpha } from '../fit-timeseries-chart-theme';
import { cssToRgb } from '../../../../../utils/css-rgb.util';

export function drawPrimary(
  canvas: HTMLCanvasElement | null | undefined,
  input: RenderInput,
): { min: number; max: number } {
  const s = initCanvas(canvas, input.records, viewWindow(input));
  if (!s) return { min: 0, max: 0 };
  const { ctx, W, H, xOf, xOfT, mT, mB, mL, mR } = s;
  const accent = input.theme.accentHex;
  const records = input.records;
  const t0 = records[0].timestamp;
  const chartH = H - mT - mB;
  const top = mT,
    bottom = mT + chartH;
  const cycling = isCycling(input.sportType);
  const swimming = isSwimming(input.sportType);

  let maxP = 1,
    maxS = 1;
  let minPace = 0,
    maxPace = 1;
  let primaryMin = 0,
    primaryMax = 0;
  let yOf: (v: number) => number;
  if (cycling) {
    // Scale to the bulk of the ride, not to a 2-second sprint: spikes are capped at the top.
    maxP = niceCeil(
      Math.max(input.ftp ? input.ftp * 1.3 : 0, robustMax(records.map((r) => r.power))),
    );
    yOf = (v) => top + chartH * (1 - Math.min(v, maxP * 1.02) / maxP);
    primaryMax = maxP;
  } else if (swimming) {
    const paces = records
      .map((r) => (r.speed || 0) * 3.6)
      .filter((v) => v > 0.5)
      .map((v) => 360 / v);
    if (paces.length === 0) {
      minPace = 60;
      maxPace = 180;
    } else {
      const lo = Math.min(...paces);
      const hi = Math.max(...paces);
      const pad = Math.max((hi - lo) * 0.05, 2);
      minPace = Math.max(0, lo - pad);
      maxPace = hi + pad;
    }
    primaryMin = minPace;
    primaryMax = maxPace;
    const range = maxPace - minPace || 1;
    yOf = (paceVal) => top + chartH * ((paceVal - minPace) / range);
  } else {
    const sp = records.map((r) => (r.speed || 0) * 3.6);
    maxS = Math.max(...sp.filter((v) => v > 0), 1);
    yOf = (v) => top + chartH * (1 - v / maxS);
    primaryMax = maxS;
  }

  const plotValue = (speedKmh: number) => speedToPlotValue(speedKmh, swimming, primaryMax);

  const primaryTicks = cycling
    ? niceTicks(0, maxP)
    : swimming
      ? niceTicks(minPace, maxPace, 3)
      : niceTicks(0, maxS, 5).filter((v) => v > 0.5);
  drawGrid(s, primaryTicks, yOf, input.theme);

  clipPlot(s);

  if (cycling && input.ftp) {
    const fy = yOf(input.ftp);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = input.theme.gridStrong;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mL, fy);
    ctx.lineTo(W - mR, fy);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = input.theme.axisText;
    ctx.font = AXIS_FONT;
    ctx.textAlign = 'right';
    ctx.fillText(`FTP ${input.ftp}`, W - mR - 4, fy - 4);
  }

  if (useZoneBlocks(input)) {
    const zBlocks = input.zoneBlocks;
    const filter = input.zoneFilters;
    const hasFilter = !!filter && filter.size > 0;
    for (let bi = 0; bi < zBlocks.length; bi++) {
      const b = zBlocks[bi];
      const x1 = xOf(b.startIndex);
      const x2 = bi + 1 < zBlocks.length ? xOf(zBlocks[bi + 1].startIndex) : xOf(b.endIndex);
      const val = cycling ? b.avgPower : plotValue(b.avgSpeed);
      const y = yOf(val);
      const active = !hasFilter || filter!.has(b.zoneLabel);
      const [br, bg, bb] = active ? (cssToRgb(b.color) ?? DIM_RGB) : DIM_RGB;
      const fillAlpha = active ? 0.25 : 0.08;
      const strokeAlpha = active ? 1 : 0.45;
      ctx.fillStyle = `rgba(${br},${bg},${bb},${fillAlpha})`;
      ctx.fillRect(x1, y, x2 - x1, bottom - y);
      ctx.strokeStyle = `rgba(${br},${bg},${bb},${strokeAlpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.stroke();
    }
  } else if (usePlannedBlocks(input)) {
    interface PlannedBlockGeom {
      x1: number;
      x2: number;
      y: number;
      targetY: number | null;
      color: string;
      rgb: [number, number, number];
    }
    const blocks: PlannedBlockGeom[] = [];
    let acc = 0;
    for (let bi = 0; bi < input.blockSummaries.length; bi++) {
      const b = input.blockSummaries[bi];
      const x1 = xOfT(acc);
      const x2 = xOfT(acc + b.durationSeconds);
      const speedKmh =
        b.distanceMeters && b.durationSeconds > 0
          ? (b.distanceMeters / b.durationSeconds) * 3.6
          : 0;
      const val = cycling ? b.actualPower : plotValue(speedKmh);
      const y = yOf(val);
      const targetY = b.targetPower > 0 ? yOf(b.targetPower) : null;
      const rgb = cssToRgb(input.blockColors[bi] || accent) ?? DIM_RGB;
      blocks.push({
        x1,
        x2,
        y,
        targetY,
        color: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`,
        rgb,
      });
      acc += b.durationSeconds;
    }

    for (const blk of blocks) {
      if (blk.targetY === null) continue;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = input.theme.gridStrong;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(blk.x1, blk.targetY);
      ctx.lineTo(blk.x2, blk.targetY);
      ctx.stroke();
      ctx.restore();
    }

    for (const blk of blocks) {
      const [r, g, b] = blk.rgb;
      ctx.fillStyle = `rgba(${r},${g},${b},0.25)`;
      ctx.fillRect(blk.x1, blk.y, blk.x2 - blk.x1, bottom - blk.y);
    }

    ctx.lineWidth = 1;
    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      ctx.strokeStyle = blk.color;
      ctx.beginPath();
      ctx.moveTo(blk.x1, blk.y);
      ctx.lineTo(blk.x2, blk.y);
      if (i < blocks.length - 1) ctx.lineTo(blk.x2, blocks[i + 1].y);
      ctx.stroke();
    }
  } else {
    const ds = input.downsampled;
    const dsX = (i: number) => xOfT(ds[i].timestamp - t0);
    if (cycling) {
      const vals = ds.map((r) => r.power);
      if (vals.length > 1) {
        ctx.beginPath();
        ctx.moveTo(dsX(0), bottom);
        vals.forEach((p, i) => ctx.lineTo(dsX(i), yOf(p)));
        ctx.lineTo(dsX(ds.length - 1), bottom);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, top, 0, bottom);
        g.addColorStop(0, withAlpha(input.theme.accentRgb, 0.5));
        g.addColorStop(1, withAlpha(input.theme.accentRgb, 0.03));
        ctx.fillStyle = g;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(dsX(0), yOf(vals[0]));
        vals.forEach((p, i) => ctx.lineTo(dsX(i), yOf(p)));
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else {
      const vals = ds.map((r) => plotValue((r.speed || 0) * 3.6));
      if (vals.length > 1) {
        ctx.beginPath();
        ctx.moveTo(dsX(0), bottom);
        vals.forEach((v, i) => ctx.lineTo(dsX(i), yOf(v)));
        ctx.lineTo(dsX(ds.length - 1), bottom);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, top, 0, bottom);
        g.addColorStop(0, withAlpha(input.theme.accentRgb, 0.5));
        g.addColorStop(1, withAlpha(input.theme.accentRgb, 0.03));
        ctx.fillStyle = g;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(dsX(0), yOf(vals[0]));
        vals.forEach((v, i) => ctx.lineTo(dsX(i), yOf(v)));
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  drawBlockBounds(ctx, input, xOfT, top, bottom);

  if (input.hoverIdx !== null) {
    const hx = xOf(input.hoverIdx);
    drawCrosshair(ctx, input.theme, input.hoverIdx, hx, top, bottom);
    const hCtx = buildHoverContext(input, primaryMax);
    if (hCtx) {
      const val = hoverPrimaryValue(hCtx, input.hoverIdx, t0);
      drawDot(ctx, input.theme, hx, yOf(val), accent);
    }
  }

  ctx.restore();

  const fmtPace = (secs: number) =>
    `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;
  if (cycling) {
    drawYLabels(s, primaryTicks, yOf, (v) => String(Math.round(v)), input.theme);
    drawLaneTitle(s, input.labels.power, 'W', accent, input.theme);
  } else if (swimming) {
    drawYLabels(s, primaryTicks, yOf, fmtPace, input.theme);
    drawLaneTitle(s, input.labels.pace, '/100m', accent, input.theme);
  } else {
    drawYLabels(s, primaryTicks, yOf, (v) => fmtPace(3600 / v), input.theme);
    drawLaneTitle(s, input.labels.pace, '/km', accent, input.theme);
  }

  drawAxisSpine(ctx, s, input.theme);

  return { min: primaryMin, max: primaryMax };
}
