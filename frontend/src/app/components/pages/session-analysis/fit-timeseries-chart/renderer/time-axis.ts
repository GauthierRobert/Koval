import { marginsForWidth, pickTickInterval } from '../fit-timeseries-chart.utils';
import { AXIS_FONT } from '../fit-timeseries-chart-axes';
import { RenderInput } from './render-types';
import { viewWindow } from './canvas-frame';
import { formatEffortDuration } from '../../../../../utils/effort-duration.util';

export function drawXAxis(canvas: HTMLCanvasElement | null | undefined, input: RenderInput): void {
  if (!canvas || !input.records.length) return;
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.offsetWidth || 600;
  const H = canvas.offsetHeight || 22;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const { mL, mR } = marginsForWidth(W);
  const records = input.records;
  const n = records.length;
  const t0 = records[0].timestamp;
  const fullSec = records[n - 1].timestamp - t0 || n;
  const cW = W - mL - mR;
  const view = viewWindow(input);
  const vStart = view.startSec;
  const vEnd = view.endSec;
  const span = vEnd - vStart || fullSec;
  const xOfT = (sec: number) => mL + ((sec - vStart) / span) * cW;

  const tick = pickTickInterval(span, cW);
  ctx.fillStyle = input.theme.axisText;
  ctx.font = AXIS_FONT;
  ctx.textAlign = 'center';
  const firstTick = Math.ceil(vStart / tick) * tick;
  for (let sec = firstTick; sec <= vEnd + 0.5; sec += tick) {
    ctx.fillText(formatEffortDuration(sec), xOfT(sec), 14);
  }

  if (input.hoverIdx !== null) {
    const hx = xOfT(records[input.hoverIdx].timestamp - t0);
    ctx.save();
    ctx.strokeStyle = input.theme.crosshair;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx, 0);
    ctx.lineTo(hx, 4);
    ctx.stroke();
    ctx.restore();
  }
}
