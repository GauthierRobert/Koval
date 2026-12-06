export interface AreaFill {
  rgb: [number, number, number];
  top: number;
  bottom: number;
}

export function fillSteppedArea(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x1: number; x2: number; y: number }>,
  fill: AreaFill,
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x1, fill.bottom);
  for (const p of pts) {
    ctx.lineTo(p.x1, p.y);
    ctx.lineTo(p.x2, p.y);
  }
  ctx.lineTo(pts[pts.length - 1].x2, fill.bottom);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, fill.top, 0, fill.bottom);
  const [r, gC, b] = fill.rgb;
  g.addColorStop(0, `rgba(${r},${gC},${b},0.35)`);
  g.addColorStop(1, `rgba(${r},${gC},${b},0.03)`);
  ctx.fillStyle = g;
  ctx.fill();
}

export const DIM_RGB: [number, number, number] = [140, 148, 158];

export function drawSteppedLine(
  ctx: CanvasRenderingContext2D,
  xOf: (i: number) => number,
  yOf: (v: number) => number,
  blocks: Array<{ s: number; e: number; v: number }>,
  color: string,
  fill?: AreaFill,
): void {
  const pts = blocks.map((b, i) => ({
    x1: xOf(b.s),
    x2: i + 1 < blocks.length ? xOf(blocks[i + 1].s) : xOf(b.e),
    y: yOf(b.v),
  }));
  if (fill) fillSteppedArea(ctx, pts, fill);
  ctx.lineWidth = 1;
  ctx.strokeStyle = color;
  ctx.beginPath();
  pts.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x1, p.y);
    else ctx.lineTo(p.x1, p.y);
    ctx.lineTo(p.x2, p.y);
  });
  ctx.stroke();
}

export function drawSteppedBlockLine(
  ctx: CanvasRenderingContext2D,
  xOfT: (sec: number) => number,
  yOf: (v: number) => number,
  blocks: Array<{ dur: number; v: number }>,
  color: string,
  fill?: AreaFill,
): void {
  const pts: Array<{ x1: number; x2: number; y: number }> = [];
  let t = 0;
  for (const b of blocks) {
    pts.push({ x1: xOfT(t), x2: xOfT(t + b.dur), y: yOf(b.v) });
    t += b.dur;
  }
  if (fill) fillSteppedArea(ctx, pts, fill);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  pts.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x1, p.y);
    else ctx.lineTo(p.x1, p.y);
    ctx.lineTo(p.x2, p.y);
  });
  ctx.stroke();
}

export function fillPolyline(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>,
  fill: AreaFill,
): void {
  if (points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, fill.bottom);
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.lineTo(points[points.length - 1].x, fill.bottom);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, fill.top, 0, fill.bottom);
  const [r, gC, b] = fill.rgb;
  g.addColorStop(0, `rgba(${r},${gC},${b},0.35)`);
  g.addColorStop(1, `rgba(${r},${gC},${b},0.03)`);
  ctx.fillStyle = g;
  ctx.fill();
}

/** 99.5th percentile of the positive values: a scale top that ignores a few sprint spikes. */
export function robustMax(values: number[]): number {
  const pos = values.filter((v) => v > 0);
  if (!pos.length) return 0;
  pos.sort((a, b) => a - b);
  const p = pos[Math.min(pos.length - 1, Math.floor(pos.length * 0.995))];
  return Math.max(p * 1.08, pos[pos.length - 1] <= p * 1.15 ? pos[pos.length - 1] : 0);
}
