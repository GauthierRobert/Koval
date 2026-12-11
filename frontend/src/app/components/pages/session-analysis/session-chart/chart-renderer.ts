import { afterNextRender, DestroyRef, inject, Signal, signal } from '@angular/core';
import { Columns, MetricKey } from '../analysis/series';
import { formatTick, Lane, laneY } from './chart-layout';

/** Colours resolved from the host's CSS custom properties (theme-aware). */
export interface ChartPalette {
  power: string;
  hr: string;
  speed: string;
  cadence: string;
  elevation: string;
  grid: string;
  text: string;
  cross: string;
  select: string;
  /** Wash laid over samples outside the zone filter. */
  veil: string;
  font: string;
}

export interface PlotBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface BaseFrame {
  box: PlotBox;
  lanes: Lane[];
  columns: Partial<Record<MetricKey, Columns>>;
  /** Per column: share of samples inside the active zone filter (null = no filter). */
  mask: Float32Array | null;
  /** Zone colour for the primary lane's values; null draws it in its metric colour. */
  zoneColor: ((v: number) => string) | null;
  zoneLane: MetricKey | null;
  refLines: { key: MetricKey; value: number; label: string }[];
  xTicks: { x: number; label: string }[];
  palette: ChartPalette;
}

export interface OverlayFrame {
  box: PlotBox;
  lanes: Lane[];
  palette: ChartPalette;
  /** Plot-relative x of the cursor. */
  cursorX: number | null;
  dots: { key: MetricKey; value: number }[];
  /** Plot-relative x range of the selection. */
  selection: [number, number] | null;
}

const DIMMED = 0.18;

export function resolvePalette(host: HTMLElement): ChartPalette {
  const s = getComputedStyle(host);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    power: v('--sc-power', '#f59e0b'),
    hr: v('--sc-hr', '#ef4444'),
    speed: v('--sc-speed', '#22d3ee'),
    cadence: v('--sc-cadence', '#a78bfa'),
    elevation: v('--sc-elevation', '#9ca3af'),
    grid: v('--sc-grid', 'rgba(255,255,255,0.07)'),
    text: v('--sc-text', 'rgba(255,255,255,0.5)'),
    cross: v('--sc-cross', 'rgba(255,255,255,0.6)'),
    select: v('--sc-select', 'rgba(255,255,255,0.08)'),
    veil: v('--sc-veil', 'rgba(16,16,22,0.72)'),
    font: s.fontFamily || 'Inter, sans-serif',
  };
}

/** Sizes the canvas backing store to the device pixel ratio and returns a scaled context. */
export function prepareCanvas(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
): CanvasRenderingContext2D {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

export function drawBase(ctx: CanvasRenderingContext2D, f: BaseFrame): void {
  const { box, palette } = f;
  ctx.save();
  ctx.translate(box.left, box.top);
  ctx.font = `500 10px ${palette.font}`;
  ctx.textBaseline = 'middle';

  // Vertical time grid across every lane, then per-lane horizontal grid + gutter labels.
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const t of f.xTicks) {
    const x = Math.round(t.x) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, box.height);
  }
  ctx.stroke();

  for (const lane of f.lanes) {
    ctx.beginPath();
    ctx.strokeStyle = palette.grid;
    const base = Math.round(lane.top + lane.height) + 0.5;
    ctx.moveTo(0, base);
    ctx.lineTo(box.width, base);
    for (const v of lane.ticks) {
      const y = Math.round(laneY(lane, v)) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(box.width, y);
    }
    ctx.stroke();
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'right';
    for (const v of lane.ticks)
      ctx.fillText(formatTick(lane.key, v, lane.invert), -8, laneY(lane, v));

    const cols = f.columns[lane.key];
    if (!cols) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, lane.top - 1, box.width, lane.height + 2);
    ctx.clip();
    if (f.zoneColor && f.zoneLane === lane.key) drawZoneArea(ctx, lane, cols, f.mask, f.zoneColor);
    else
      drawLineArea(
        ctx,
        lane,
        cols,
        f.mask,
        palette[lane.key],
        palette.veil,
        lane.key === 'elevation',
      );
    ctx.restore();
  }

  for (const ref of f.refLines) {
    const lane = f.lanes.find((l) => l.key === ref.key);
    if (!lane || ref.value <= lane.lo || ref.value >= lane.hi) continue;
    const y = Math.round(laneY(lane, ref.value)) + 0.5;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = palette.cross;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(box.width, y);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(ref.label, box.width - 4, y - 3);
    ctx.textBaseline = 'middle';
  }

  ctx.fillStyle = palette.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const t of f.xTicks) {
    if (t.x < 12 || t.x > box.width - 12) continue;
    ctx.fillText(t.label, t.x, box.height + 8);
  }
  ctx.restore();
}

/** Power (or pace) silhouette coloured column by column with the zone of its value. */
function drawZoneArea(
  ctx: CanvasRenderingContext2D,
  lane: Lane,
  cols: Columns,
  mask: Float32Array | null,
  zoneColor: (v: number) => string,
): void {
  const base = lane.top + lane.height;
  const n = cols.mean.length;
  for (let c = 0; c < n; c++) {
    const v = cols.mean[c];
    if (Number.isNaN(v)) continue;
    const y = laneY(lane, v);
    const color = zoneColor(v);
    const alpha = mask && mask[c] < 0.5 ? DIMMED : 1;
    ctx.globalAlpha = 0.42 * alpha;
    ctx.fillStyle = color;
    ctx.fillRect(c, y, 1.02, base - y);
  }

  // Outline: one continuous 1px line that takes the zone colour of the column it leaves
  // (a cap per column reads as pixel noise). A new stroke starts when the colour, the dimming
  // or the data (gap) changes.
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const dimmed = (c: number) => !!mask && mask[c] < 0.5;
  let c = 0;
  while (c < n - 1) {
    if (Number.isNaN(cols.mean[c]) || Number.isNaN(cols.mean[c + 1])) {
      c++;
      continue;
    }
    const color = zoneColor(cols.mean[c]);
    const dim = dimmed(c);
    ctx.strokeStyle = color;
    ctx.globalAlpha = dim ? DIMMED : 1;
    ctx.beginPath();
    ctx.moveTo(c + 0.5, laneY(lane, cols.mean[c]));
    do {
      c++;
      ctx.lineTo(c + 0.5, laneY(lane, cols.mean[c]));
    } while (
      c < n - 1 &&
      !Number.isNaN(cols.mean[c + 1]) &&
      zoneColor(cols.mean[c]) === color &&
      dimmed(c) === dim
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawLineArea(
  ctx: CanvasRenderingContext2D,
  lane: Lane,
  cols: Columns,
  mask: Float32Array | null,
  color: string,
  veil: string,
  solidFill: boolean,
): void {
  const base = lane.top + lane.height;
  const n = cols.mean.length;
  const segments: [number, number][] = [];
  let start = -1;
  for (let c = 0; c <= n; c++) {
    const ok = c < n && !Number.isNaN(cols.mean[c]);
    if (ok && start < 0) start = c;
    if (!ok && start >= 0) {
      segments.push([start, c - 1]);
      start = -1;
    }
  }
  const path = (a: number, b: number) => {
    ctx.moveTo(a + 0.5, laneY(lane, cols.mean[a]));
    for (let c = a + 1; c <= b; c++) ctx.lineTo(c + 0.5, laneY(lane, cols.mean[c]));
  };

  // Soft area under the line (a solid band for terrain), fading to the baseline.
  const grad = ctx.createLinearGradient(0, lane.top, 0, base);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad;
  ctx.globalAlpha = solidFill ? 0.35 : 0.16;
  ctx.beginPath();
  for (const [a, b] of segments) {
    path(a, b);
    ctx.lineTo(b + 0.5, base);
    ctx.lineTo(a + 0.5, base);
    ctx.closePath();
  }
  ctx.fill();

  ctx.globalAlpha = 1;
  ctx.strokeStyle = color;
  ctx.lineWidth = solidFill ? 1.25 : 1.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [a, b] of segments) path(a, b);
  ctx.stroke();

  // Outside the zone filter: veil the line instead of hiding it, so context stays readable.
  if (mask) {
    ctx.fillStyle = veil;
    for (let c = 0; c < n; c++) if (mask[c] < 0.5) ctx.fillRect(c, lane.top, 1.02, lane.height);
  }
}

export function drawOverlay(ctx: CanvasRenderingContext2D, f: OverlayFrame): void {
  const { box, palette } = f;
  ctx.save();
  ctx.translate(box.left, box.top);
  if (f.selection) {
    const [a, b] = f.selection;
    const x0 = Math.max(0, Math.min(a, b));
    const x1 = Math.min(box.width, Math.max(a, b));
    ctx.fillStyle = palette.select;
    ctx.fillRect(x0, 0, x1 - x0, box.height);
    ctx.strokeStyle = palette.cross;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(x0) + 0.5, 0);
    ctx.lineTo(Math.round(x0) + 0.5, box.height);
    ctx.moveTo(Math.round(x1) - 0.5, 0);
    ctx.lineTo(Math.round(x1) - 0.5, box.height);
    ctx.stroke();
  }
  if (f.cursorX != null && f.cursorX >= 0 && f.cursorX <= box.width) {
    const x = Math.round(f.cursorX) + 0.5;
    ctx.strokeStyle = palette.cross;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, box.height);
    ctx.stroke();
    for (const d of f.dots) {
      const lane = f.lanes.find((l) => l.key === d.key);
      if (!lane || Number.isNaN(d.value)) continue;
      const y = laneY(lane, d.value);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = palette[d.key];
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Series palette resolved from the host's CSS variables, re-read when the theme changes. Call in
 * an injection context.
 */
export function themePalette(host: () => HTMLElement): Signal<ChartPalette | null> {
  const palette = signal<ChartPalette | null>(null);
  const destroyRef = inject(DestroyRef);
  afterNextRender(() => {
    palette.set(resolvePalette(host()));
    const mo = new MutationObserver(() => palette.set(resolvePalette(host())));
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-theme-pack'],
    });
    destroyRef.onDestroy(() => mo.disconnect());
  });
  return palette.asReadonly();
}
