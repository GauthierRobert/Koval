import { PacingSegment } from '../../../services/pacing.service';

export type TerrainKind = 'climb' | 'rolling' | 'descent';
export type PlanDetail = 'coarse' | 'normal' | 'fine';
export type PacingSport = 'BIKE' | 'RUN';

export interface SectionFeed {
  distance: number;
  suggestion: string;
}

/** A stretch of the course with one kind of terrain, and the plan to ride or run it. */
export interface TerrainSection {
  index: number;
  kind: TerrainKind;
  steep: boolean;
  segmentStart: number;
  segmentEnd: number;
  startDistance: number;
  endDistance: number;
  distance: number;
  meanGradient: number;
  elevationGain: number;
  elevationLoss: number;
  totalTime: number;
  /** Elapsed time since the start of this discipline when the section ends. */
  clockAtEnd: number;
  /** Bike: time-weighted mean target power, with the 10th–90th percentile of segment targets. */
  targetPower?: number;
  powerLow?: number;
  powerHigh?: number;
  /** Run: mean pace (s/km), with the fastest and slowest decile of segment paces. */
  paceSecPerKm?: number;
  paceFast?: number;
  paceSlow?: number;
  meanSpeedKmh: number;
  /** Bike: distance-weighted head (+) / tail (-) wind over the section (km/h), when wind was modelled. */
  headwindKmh?: number;
  feeds: SectionFeed[];
}

/** Gradient (%) above which smoothed terrain counts as climbing, below minus which as descending. */
const TERRAIN_THRESHOLD = 2;
/** Gradients are smoothed over ±300 m so GPS noise does not split a section; short bumps merge later. */
const SMOOTHING_HALF_WINDOW_M = 300;
const STEEP_GRADIENT = 5;
/** Gradient gap (%) under which both neighbours count as equally close to a short span. */
const GRADIENT_TIE = 0.5;

/** Shortest section per detail level: shorter stretches merge into the longer neighbour. */
const MIN_SECTION_M: Record<PacingSport, Record<PlanDetail, number>> = {
  BIKE: { coarse: 2000, normal: 1000, fine: 500 },
  RUN: { coarse: 1000, normal: 500, fine: 250 },
};

interface Span {
  kind: TerrainKind;
  start: number;
  end: number;
}

/**
 * Splits a pacing plan into terrain sections (climb, rolling, descent): the rows of the race plan.
 * Grouping by terrain rather than by power keeps the plan readable: a hilly 92 km bike course gives
 * 6 to 18 sections instead of hundreds of near-identical power bands.
 */
export function buildTerrainSections(
  segments: PacingSegment[],
  sport: PacingSport,
  detail: PlanDetail,
): TerrainSection[] {
  if (!segments.length) return [];
  const kinds = classify(segments);
  const spans = mergeShortSpans(runsOf(kinds), segments, MIN_SECTION_M[sport][detail]);
  const clock = cumulativeTimes(segments);
  return spans.map((span, i) => summarize(segments, span, i, clock));
}

export function parsePaceSeconds(pace: string | undefined): number | null {
  if (!pace) return null;
  const match = /^(\d+):(\d{2})/.exec(pace);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function formatPace(secPerKm: number): string {
  const s = Math.round(secPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function classify(segments: PacingSegment[]): TerrainKind[] {
  const mid = segments.map((s) => (s.startDistance + s.endDistance) / 2);
  let lo = 0;
  let hi = 0;
  let weighted = 0;
  let length = 0;
  return segments.map((_, i) => {
    // Sliding window over [mid - w, mid + w], weighted by segment length.
    while (hi < segments.length && mid[hi] <= mid[i] + SMOOTHING_HALF_WINDOW_M) {
      const len = segments[hi].endDistance - segments[hi].startDistance;
      weighted += segments[hi].gradient * len;
      length += len;
      hi++;
    }
    while (mid[lo] < mid[i] - SMOOTHING_HALF_WINDOW_M) {
      const len = segments[lo].endDistance - segments[lo].startDistance;
      weighted -= segments[lo].gradient * len;
      length -= len;
      lo++;
    }
    const gradient = length > 0 ? weighted / length : segments[i].gradient;
    if (gradient > TERRAIN_THRESHOLD) return 'climb';
    if (gradient < -TERRAIN_THRESHOLD) return 'descent';
    return 'rolling';
  });
}

function runsOf(kinds: TerrainKind[]): Span[] {
  const spans: Span[] = [];
  kinds.forEach((kind, i) => {
    const last = spans[spans.length - 1];
    if (last && last.kind === kind) last.end = i;
    else spans.push({ kind, start: i, end: i });
  });
  return spans;
}

function mergeShortSpans(spans: Span[], segments: PacingSegment[], minLength: number): Span[] {
  const length = (s: Span) => segments[s.end].endDistance - segments[s.start].startDistance;
  for (;;) {
    let shortest = -1;
    spans.forEach((s, i) => {
      if (length(s) < minLength && (shortest < 0 || length(s) < length(spans[shortest]))) {
        shortest = i;
      }
    });
    if (shortest < 0 || spans.length === 1) return spans;

    const span = spans[shortest];
    const target = mergeTarget(span, spans[shortest - 1], spans[shortest + 1], segments, length);
    target.start = Math.min(target.start, span.start);
    target.end = Math.max(target.end, span.end);
    spans.splice(shortest, 1);
    for (let i = spans.length - 1; i > 0; i--) {
      if (spans[i].kind === spans[i - 1].kind) {
        spans[i - 1].end = spans[i].end;
        spans.splice(i, 1);
      }
    }
  }
}

/**
 * The neighbour a short span joins: the one whose real (unsmoothed) mean gradient is closest, so the
 * dip just past a summit joins the flat or descent after it instead of the climb, and the plan never
 * tells the rider to hold climbing power downhill. On a tie (a bump between two flats) the longer
 * neighbour wins.
 */
function mergeTarget(
  span: Span,
  prev: Span | undefined,
  next: Span | undefined,
  segments: PacingSegment[],
  length: (s: Span) => number,
): Span {
  if (!prev) return next!;
  if (!next) return prev;
  const own = meanGradient(segments, span);
  const toPrev = Math.abs(meanGradient(segments, prev) - own);
  const toNext = Math.abs(meanGradient(segments, next) - own);
  if (Math.abs(toPrev - toNext) > GRADIENT_TIE) return toPrev < toNext ? prev : next;
  return length(prev) >= length(next) ? prev : next;
}

function meanGradient(segments: PacingSegment[], span: Span): number {
  let weighted = 0;
  let length = 0;
  for (let i = span.start; i <= span.end; i++) {
    const len = segments[i].endDistance - segments[i].startDistance;
    weighted += segments[i].gradient * len;
    length += len;
  }
  return length > 0 ? weighted / length : 0;
}

function cumulativeTimes(segments: PacingSegment[]): number[] {
  let total = 0;
  return segments.map((s) => (total += s.estimatedSegmentTime));
}

function summarize(
  segments: PacingSegment[],
  span: Span,
  index: number,
  clock: number[],
): TerrainSection {
  const slice = segments.slice(span.start, span.end + 1);
  let distance = 0;
  let weightedGradient = 0;
  let time = 0;
  let weightedPower = 0;
  let gain = 0;
  let loss = 0;
  let windDistance = 0;
  let weightedWind = 0;
  const powers: number[] = [];
  const paces: number[] = [];
  const feeds: SectionFeed[] = [];

  slice.forEach((seg, i) => {
    const len = seg.endDistance - seg.startDistance;
    distance += len;
    weightedGradient += seg.gradient * len;
    time += seg.estimatedSegmentTime;
    if (seg.headwindKmh != null) {
      windDistance += len;
      weightedWind += seg.headwindKmh * len;
    }
    if (seg.targetPower != null) {
      weightedPower += seg.targetPower * seg.estimatedSegmentTime;
      powers.push(seg.targetPower);
    }
    const pace = parsePaceSeconds(seg.targetPace);
    if (pace != null) paces.push(pace);
    const next = i + 1 < slice.length ? slice[i + 1] : segments[span.end + 1];
    const delta = next ? next.elevation - seg.elevation : (seg.gradient / 100) * len;
    if (delta > 0) gain += delta;
    else loss -= delta;
    if (seg.nutritionSuggestion) {
      feeds.push({ distance: seg.startDistance, suggestion: seg.nutritionSuggestion });
    }
  });

  const meanGradient = distance > 0 ? weightedGradient / distance : 0;
  const section: TerrainSection = {
    index: index + 1,
    kind: span.kind,
    steep: Math.abs(meanGradient) > STEEP_GRADIENT,
    segmentStart: span.start,
    segmentEnd: span.end,
    startDistance: slice[0].startDistance,
    endDistance: slice[slice.length - 1].endDistance,
    distance,
    meanGradient,
    elevationGain: Math.round(gain),
    elevationLoss: Math.round(loss),
    totalTime: time,
    clockAtEnd: clock[span.end],
    meanSpeedKmh: time > 0 ? distance / 1000 / (time / 3600) : 0,
    feeds,
  };
  if (powers.length) {
    section.targetPower = Math.round(weightedPower / time);
    section.powerLow = percentile(powers, 0.1);
    section.powerHigh = percentile(powers, 0.9);
  }
  if (windDistance > 0) section.headwindKmh = Math.round((weightedWind / windDistance) * 10) / 10;
  if (paces.length && distance > 0) {
    section.paceSecPerKm = time / (distance / 1000);
    section.paceFast = percentile(paces, 0.1);
    section.paceSlow = percentile(paces, 0.9);
  }
  return section;
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}
