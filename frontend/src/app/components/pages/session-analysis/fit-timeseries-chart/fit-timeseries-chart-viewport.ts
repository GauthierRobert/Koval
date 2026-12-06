import { FitRecord } from '../../../../services/metrics.service';
import { marginsForWidth } from './fit-timeseries-chart.utils';

/**
 * Pure viewport math for the stacked chart: the visible time window (zoom/pan),
 * pixel ↔ time mapping and record lookup. No DOM access, so it is unit-testable.
 */

/** Visible window in elapsed seconds from the session start. null/null = full range. */
export interface ViewWindow {
  start: number | null;
  end: number | null;
}

/** Plot geometry in stack-local CSS pixels. */
export interface PlotGeometry {
  mL: number;
  cW: number;
  cursorX: number;
}

/** Session length in seconds (0 when there are fewer than two records). */
export function fullDurationSec(records: FitRecord[]): number {
  const n = records.length;
  if (n < 2) return 0;
  return records[n - 1].timestamp - records[0].timestamp || n;
}

/** Smallest window we allow, so the view always keeps a handful of samples. */
export function minSpanSec(full: number): number {
  return Math.min(full, Math.max(5, full / 2000));
}

/**
 * Clamps a [start, end] window (elapsed seconds) to the session. Snaps back to the
 * full range (null/null) once the window spans the whole ride. Expects `full > 0`.
 */
export function clampViewWindow(full: number, startSec: number, endSec: number): ViewWindow {
  const span = Math.min(full, Math.max(minSpanSec(full), endSec - startSec));
  const start = Math.max(0, Math.min(startSec, full - span));
  const end = start + span;
  if (start <= 0.5 && end >= full - 0.5) return { start: null, end: null };
  return { start, end };
}

/** Plot geometry for a stack of the given bounding box; cursor defaults to the plot centre. */
export function plotGeometryFor(
  rect: { left: number; width: number },
  clientX?: number,
): PlotGeometry {
  const { mL, mR } = marginsForWidth(rect.width);
  const cW = rect.width - mL - mR;
  const cursorX = clientX != null ? clientX - rect.left : mL + cW / 2;
  return { mL, cW, cursorX };
}

/** Time mapping used by the renderer: first timestamp, window bounds and span. */
export interface TimeMapping {
  t0: number;
  vStart: number;
  span: number;
}

export function timeMapping(records: FitRecord[], view: ViewWindow): TimeMapping {
  const t0 = records[0].timestamp;
  const fullSec = records[records.length - 1].timestamp - t0 || records.length;
  const vStart = view.start ?? 0;
  const vEnd = view.end ?? fullSec;
  return { t0, vStart, span: vEnd - vStart || fullSec };
}

/** Index of the record whose timestamp is closest to `targetT` (records sorted by time). */
export function nearestRecordIndex(records: FitRecord[], targetT: number): number {
  let lo = 0,
    hi = records.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (records[mid].timestamp < targetT) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 &&
    Math.abs(records[lo - 1].timestamp - targetT) < Math.abs(records[lo].timestamp - targetT)
    ? lo - 1
    : lo;
}

/**
 * Horizontal pixel extent of the [startIdx, endIdx] selection, clamped to the visible
 * plot so a partly off-screen selection doesn't bleed into the axis margins while zoomed.
 */
export function selectionRectPx(
  records: FitRecord[],
  startIdx: number,
  endIdx: number,
  width: number,
  view: ViewWindow,
): { left: number; width: number } {
  const { mL, mR } = marginsForWidth(width);
  const cW = width - mL - mR;
  const { t0, vStart, span } = timeMapping(records, view);
  const a = Math.min(startIdx, endIdx);
  const b = Math.max(startIdx, endIdx);
  const xOfT = (sec: number) => mL + ((sec - vStart) / span) * cW;
  const left = mL,
    right = mL + cW;
  const xA = Math.max(left, Math.min(right, xOfT(records[a].timestamp - t0)));
  const xB = Math.max(left, Math.min(right, xOfT(records[b].timestamp - t0)));
  return { left: xA, width: Math.max(0, xB - xA) };
}

/** Wheel gesture: Ctrl/⌘ zooms around the cursor, Shift or horizontal scroll pans. */
export type WheelAction = 'zoom' | 'pan' | null;

export function wheelAction(e: {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  deltaX: number;
  deltaY: number;
}): WheelAction {
  if (e.ctrlKey || e.metaKey) return 'zoom';
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return 'pan';
  return null;
}

/** New [start, end] window (unclamped) for a wheel event over the plot. */
export function wheelWindow(
  e: { shiftKey: boolean; deltaX: number; deltaY: number },
  action: 'zoom' | 'pan',
  full: number,
  vStart: number,
  vEnd: number,
  geom: PlotGeometry,
): [number, number] {
  const { mL, cW } = geom;
  const span = vEnd - vStart;
  if (action === 'zoom') {
    const fx = Math.max(0, Math.min(1, (geom.cursorX - mL) / cW));
    const anchorSec = vStart + fx * span;
    const factor = e.deltaY < 0 ? 0.82 : 1.22;
    const newSpan = Math.max(minSpanSec(full), Math.min(full, span * factor));
    const newStart = anchorSec - fx * newSpan;
    return [newStart, newStart + newSpan];
  }
  const delta = e.shiftKey ? e.deltaY || e.deltaX : e.deltaX;
  const shift = (delta / cW) * span;
  return [vStart + shift, vEnd + shift];
}

/**
 * Horizontal shift (px) that keeps a tooltip of `ttWidth` centred on `ttX` fully
 * inside a stack of `stackW`, leaving `margin` px on each side.
 */
export function tooltipEdgeShift(ttX: number, ttWidth: number, stackW: number, margin = 8): number {
  const halfW = ttWidth / 2;
  const leftEdge = ttX - halfW;
  const rightEdge = ttX + halfW;
  if (leftEdge < margin) return margin - leftEdge;
  if (rightEdge > stackW - margin) return stackW - margin - rightEdge;
  return 0;
}

/** Which data channels a session carries; elevation counts only when it varies. */
export interface RecordChannels {
  hasPower: boolean;
  hasSpeed: boolean;
  hasCadence: boolean;
  hasElevation: boolean;
}

export function detectChannels(records: FitRecord[]): RecordChannels {
  const elevations = records.filter((r) => r.elevation != null).map((r) => r.elevation!);
  return {
    hasPower: records.some((r) => r.power > 0),
    hasSpeed: records.some((r) => r.speed > 0),
    hasCadence: records.some((r) => r.cadence > 0),
    hasElevation: elevations.length >= 2 && elevations.some((v) => v !== elevations[0]),
  };
}

/** Bucket size (seconds) for downsampling: one second per hour of session, 1–30 s. */
export function pickBucketSec(records: FitRecord[]): number {
  if (records.length < 2) return 1;
  const durationSec = records[records.length - 1].timestamp - records[0].timestamp;
  const hours = Math.floor(durationSec / 3600);
  return Math.min(30, Math.max(1, hours));
}
