import { WorkoutBlock, flattenElements } from '../../../models/training.model';
import { SportType } from '../../../services/zone';
import { blockColor, blockColorIntensity } from '../../../services/zone-classification.service';

/**
 * Set brackets: a labelled bracket drawn above every top-level repeat set of a workout, e.g.
 * `2 × (3 × (2′ 105%, 1′ 92%), 5′ 55%)`, so the structure stays readable once the set is
 * flattened into bars. Pure helpers shared by the workout chart and the landing page.
 */

/** Words used inside labels, passed in so callers can translate them. */
export interface SetLabelWords {
  free: string;
  rest: string;
}

const DEFAULT_WORDS: SetLabelWords = { free: 'free', rest: 'rest' };

/** Per-bar marker, aligned with `flattenElements(blocks)`; `null` for bars outside any set. */
export interface SetMark {
  setIndex: number;
  /** Label row (0 or 1), alternating between neighbouring sets so labels never collide. */
  row: number;
  first: boolean;
  last: boolean;
  /** Set on the first bar of the set only. */
  label: string | null;
  /** Colour of the hardest block in the set, from the app's intensity palette. */
  color: string;
  /**
   * Room the label may use before it would reach the next bracket on its row, in % of the
   * first bar's width (the label's containing box). Only set on the first bar.
   */
  labelRoomPct: number | null;
}

/** A whole set as one span, in % of the workout's total duration. */
export interface SetSpan {
  leftPct: number;
  widthPct: number;
  label: string;
  row: number;
  color: string;
  /** Room the label may use before the next bracket on its row, in % of this span's width. */
  labelRoomPct: number;
}

export function isRepeatSet(el: WorkoutBlock): boolean {
  return !!el.elements && el.elements.length > 0;
}

/** Compact duration in workout shorthand: 10″, 2′, 2′20″. */
export function formatShortDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}″`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m}′` : `${m}′${s}″`;
}

function formatShortDistance(meters: number): string {
  return meters >= 1000 ? `${meters / 1000}km` : `${meters}m`;
}

function describeLeaf(el: WorkoutBlock, words: SetLabelWords): string {
  const amount = el.durationSeconds
    ? formatShortDuration(el.durationSeconds)
    : el.distanceMeters
      ? formatShortDistance(el.distanceMeters)
      : '';
  let target: string;
  if (el.zoneLabel || el.zoneTarget) target = (el.zoneLabel || el.zoneTarget)!;
  else if (el.type === 'FREE') target = words.free;
  else if (el.type === 'PAUSE') target = words.rest;
  else if (el.type === 'TRANSITION') target = el.transitionType ?? 'T';
  else if (el.intensityStart != null && el.intensityEnd != null) {
    target = `${el.intensityStart}→${el.intensityEnd}%`;
  } else target = el.intensityTarget != null ? `${el.intensityTarget}%` : '';
  return [amount, target].filter(Boolean).join(' ');
}

/** Human-readable label for a block or (nested) set. Rest between reps is shown after the set. */
export function describeElement(el: WorkoutBlock, words: SetLabelWords = DEFAULT_WORDS): string {
  if (!isRepeatSet(el)) return describeLeaf(el, words);
  const inner = el.elements!.map((child) => describeElement(child, words)).join(', ');
  const reps = el.repetitions ?? 1;
  const rest =
    el.restDurationSeconds && el.restDurationSeconds > 0 && reps > 1
      ? ` / ${formatShortDuration(el.restDurationSeconds)} ${words.rest}`
      : '';
  return `${reps} × (${inner})${rest}`;
}

/** Colour of the hardest block among `leaves`, falling back to the first leaf's colour. */
function peakColor(leaves: WorkoutBlock[], sport: SportType): string {
  let peak: WorkoutBlock | null = null;
  let peakPct = -Infinity;
  for (const leaf of leaves) {
    const pct = blockColorIntensity(leaf);
    if (pct != null && pct > peakPct) {
      peak = leaf;
      peakPct = pct;
    }
  }
  return blockColor(peak ?? leaves[0], sport);
}

interface SetLayout {
  el: WorkoutBlock;
  leaves: WorkoutBlock[];
  startSeconds: number;
  seconds: number;
}

/** Start and length of every top-level element, from a per-leaf duration. */
function layout(blocks: WorkoutBlock[], durationOf: (leaf: WorkoutBlock) => number): SetLayout[] {
  let offset = 0;
  return (blocks ?? []).map((el) => {
    const leaves = flattenElements([el]);
    const seconds = leaves.reduce((sum, leaf) => sum + durationOf(leaf), 0);
    const item = { el, leaves, startSeconds: offset, seconds };
    offset += seconds;
    return item;
  });
}

/**
 * For each set (in order), the seconds its label may span: up to the start of the next set on
 * the same row (two sets later, as rows alternate), else to the end of the workout.
 */
function labelRoomSeconds(sets: SetLayout[], totalSeconds: number): number[] {
  return sets.map((set, i) => {
    const nextSameRow = sets[i + 2];
    return (nextSameRow ? nextSameRow.startSeconds : totalSeconds) - set.startSeconds;
  });
}

/**
 * One marker per flattened bar. Index `i` of the result describes bar `i` of
 * `flattenElements(blocks)`, which flattens top-level elements in order. Pass the chart's own
 * `durationOf` so label room matches the bar widths on screen.
 */
export function computeSetMarks(
  blocks: WorkoutBlock[],
  sport: SportType = 'CYCLING',
  words: SetLabelWords = DEFAULT_WORDS,
  durationOf: (leaf: WorkoutBlock) => number = (leaf) => leaf.durationSeconds ?? 0,
): (SetMark | null)[] {
  const items = layout(blocks, durationOf);
  const total = items.reduce((sum, item) => sum + item.seconds, 0);
  const sets = items.filter((item) => isRepeatSet(item.el) && item.leaves.length > 0);
  const rooms = labelRoomSeconds(sets, total);

  const marks: (SetMark | null)[] = [];
  for (const item of items) {
    const setIndex = sets.indexOf(item);
    if (setIndex === -1) {
      item.leaves.forEach(() => marks.push(null));
      continue;
    }
    const label = describeElement(item.el, words);
    const color = peakColor(item.leaves, sport);
    const firstSeconds = durationOf(item.leaves[0]);
    const labelRoomPct = firstSeconds > 0 ? (rooms[setIndex] / firstSeconds) * 100 : null;
    item.leaves.forEach((_, i) =>
      marks.push({
        setIndex,
        row: setIndex % 2,
        first: i === 0,
        last: i === item.leaves.length - 1,
        label: i === 0 ? label : null,
        color,
        labelRoomPct: i === 0 ? labelRoomPct : null,
      }),
    );
  }
  return marks;
}

/** Sets as spans over the timeline, for charts that lay bars out by percentage of total time. */
export function computeSetSpans(
  blocks: WorkoutBlock[],
  durationOf: (leaf: WorkoutBlock) => number,
  sport: SportType = 'CYCLING',
  words: SetLabelWords = DEFAULT_WORDS,
): SetSpan[] {
  const items = layout(blocks, durationOf);
  const total = items.reduce((sum, item) => sum + item.seconds, 0);
  if (total === 0) return [];
  const sets = items.filter((item) => isRepeatSet(item.el) && item.leaves.length > 0);
  const rooms = labelRoomSeconds(sets, total);
  return sets.map((set, i) => ({
    leftPct: (set.startSeconds / total) * 100,
    widthPct: (set.seconds / total) * 100,
    label: describeElement(set.el, words),
    row: i % 2,
    color: peakColor(set.leaves, sport),
    labelRoomPct: set.seconds > 0 ? (rooms[i] / set.seconds) * 100 : 100,
  }));
}
