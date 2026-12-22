import { nearestIndex } from '../analysis/series';

/** What a key asks of a timeline: read another moment, select up to it, or change the zoom. */
export type ChartKey =
  | { kind: 'move' | 'extend'; index: number }
  | { kind: 'zoom'; factor: number }
  | { kind: 'reset' }
  | { kind: 'clear' };

export interface KeyContext {
  /** Seconds, or km when `distance`, of each record. */
  xs: Float64Array;
  /** What is in view, in the unit of `xs`. */
  window: [number, number];
  /** The record being read. */
  index: number | null;
  distance: boolean;
}

export interface KeyPress {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/** Never more than a minute, so any minute of a long ride can be read; finer once zoomed in. */
const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60];
const KM_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1];

/** About a hundredth of what is in view, on a round value. */
export function keyStep([x0, x1]: [number, number], distance: boolean): number {
  const steps = distance ? KM_STEPS : TIME_STEPS;
  const wanted = (x1 - x0) / 90;
  return steps.filter((s) => s <= wanted).pop() ?? steps[0];
}

export function chartKey(e: KeyPress, ctx: KeyContext): ChartKey | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === 'Escape') return { kind: 'clear' };
  if (e.key === '+' || e.key === '=') return { kind: 'zoom', factor: 0.5 };
  if (e.key === '-') return { kind: 'zoom', factor: 2 };
  if (e.key === '0') return { kind: 'reset' };
  const index = targetIndex(e.key, ctx);
  return index === null ? null : { kind: e.shiftKey ? 'extend' : 'move', index };
}

function targetIndex(key: string, { xs, window, index, distance }: KeyContext): number | null {
  const last = xs.length - 1;
  if (last < 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };
  if (!Object.hasOwn(steps, key)) return null;
  // The first press reads where the view starts.
  if (index === null) return nearestIndex(xs, window[0]);
  const step = keyStep(window, distance);
  const by = steps[key];
  const here = xs[index] / step;
  // On round values (1:00, 2:00…), wherever a click left the cursor.
  const from = by > 0 ? Math.floor(here + 0.01) : Math.ceil(here - 0.01);
  const next = nearestIndex(xs, (from + by) * step);
  // Sparse records: always leave the current one.
  const moved = next === index ? index + Math.sign(by) : next;
  return Math.max(0, Math.min(last, moved));
}

/** The selection after its end under the cursor went from `from` to `to`; null when empty. */
export function extendedRange(
  selection: { startIdx: number; endIdx: number } | null,
  from: number,
  to: number,
): { startIdx: number; endIdx: number } | null {
  let anchor = from;
  if (selection?.endIdx === from) anchor = selection.startIdx;
  else if (selection?.startIdx === from) anchor = selection.endIdx;
  if (anchor === to) return null;
  return { startIdx: Math.min(anchor, to), endIdx: Math.max(anchor, to) };
}
