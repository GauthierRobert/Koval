import { isSet, WorkoutBlock } from '../../../../models/training.model';
import { BuilderUnits } from '../builder-units.service';
import { BlockPath, isAutoLabel, isRamp, Purpose, purposeOf, samePath } from './builder-blocks';
import { forEachLeaf, formatClock, formatMeters, roundSeconds } from './builder-metrics';
import { shapeIcon } from './builder-shapes';

/** One leaf block as the list shows it. */
export interface LeafRowView {
  path: BlockPath;
  purpose: Purpose;
  /** Name typed by the user; when empty {@link nameKey} is shown. */
  customName: string;
  /** Translation key of the default name: the purpose, or "Ramp up/down" for a plain ramp. */
  nameKey: string;
  /** Show "· ramp" after a purpose name (a warm-up or cool-down drawn as a ramp). */
  rampSuffix: boolean;
  ramp: boolean;
  /** Pictogram of the block, redrawn as its values change. */
  icon: { d: string; color: string };
  amount: string;
  target: string;
  targetText: string;
  zone: string;
  /** Translation key of the zone's name, when the block stays in one zone. */
  zoneNameKey: string;
  swatch: string;
  selected: boolean;
}

export interface RepeatRowView {
  index: number;
  reps: number;
  customName: string;
  round: string;
  total: string;
  /** Rest between rounds, e.g. "1:00", or '' when none. */
  rest: string;
  steps: LeafRowView[];
  selected: boolean;
}

export type RowView =
  { kind: 'leaf'; leaf: LeafRowView } | { kind: 'repeat'; repeat: RepeatRowView };

export function amountText(b: WorkoutBlock): string {
  if (b.distanceMeters && !b.durationSeconds) return formatMeters(b.distanceMeters);
  return formatClock(b.durationSeconds ?? 0);
}

export function targetLabel(b: WorkoutBlock): string {
  if (isRamp(b)) return `${b.intensityStart ?? 0}→${b.intensityEnd ?? 0}%`;
  return b.intensityTarget != null && purposeHasTarget(b) ? `${b.intensityTarget}%` : '';
}

const purposeHasTarget = (b: WorkoutBlock) => !['PAUSE', 'FREE', 'TRANSITION'].includes(b.type);

function leafView(
  b: WorkoutBlock,
  path: BlockPath,
  selection: BlockPath | null,
  units: BuilderUnits,
): LeafRowView {
  const leg = units.legAt(path.index);
  const ramp = isRamp(b);
  const from = ramp ? (b.intensityStart ?? 0) : (b.intensityTarget ?? 0);
  const to = ramp ? (b.intensityEnd ?? 0) : from;
  const hasTarget = purposeHasTarget(b) && (ramp || b.intensityTarget != null);
  let zone = '';
  let zoneNameKey = '';
  let targetText = '';
  if (hasTarget) {
    const za = units.zoneOf(from, leg);
    const zb = units.zoneOf(to, leg);
    const crosses = za && zb && za !== zb;
    zone = crosses ? `${za.label} → ${zb.label}` : (za?.label ?? '');
    if (!crosses) zoneNameKey = za?.nameKey ?? '';
    const a = units.targetText(from, leg);
    targetText = ramp && a ? `${a} → ${units.targetText(to, leg)}` : a;
  }
  const ca = hasTarget ? units.colorOf(from, leg) : units.color(b, leg);
  const cb = hasTarget ? units.colorOf(to, leg) : ca;
  const purpose = purposeOf(b);
  const plainRamp = ramp && (/^ramp/i.test(b.label ?? '') || purpose === 'STEADY');
  return {
    path,
    purpose,
    customName: isAutoLabel(b.label) ? '' : b.label,
    nameKey: plainRamp
      ? `WORKOUT_BUILDER.SHAPES.${to >= from ? 'RAMP_UP' : 'RAMP_DOWN'}`
      : `WORKOUT_BUILDER.PURPOSE.${purpose}`,
    rampSuffix: ramp && !plainRamp,
    ramp,
    icon: {
      d: shapeIcon([b], units.secondsOf).d,
      color: hasTarget ? units.colorOf(Math.max(from, to), leg) : ca,
    },
    amount: amountText(b),
    target: targetLabel(b),
    targetText,
    zone,
    zoneNameKey,
    swatch: `linear-gradient(180deg, ${cb}, ${ca})`,
    selected: samePath(path, selection),
  };
}

export function buildRows(
  blocks: WorkoutBlock[],
  selection: BlockPath | null,
  units: BuilderUnits,
): RowView[] {
  return blocks.map((b, index) => {
    const top: BlockPath = { index, child: -1 };
    if (!isSet(b)) return { kind: 'leaf', leaf: leafView(b, top, selection, units) };
    const reps = b.repetitions ?? 1;
    const round = roundSeconds(b, units.secondsOf);
    const rest = b.restDurationSeconds ?? 0;
    return {
      kind: 'repeat',
      repeat: {
        index,
        reps,
        customName: /^\d+x( Set)?$/.test(b.label ?? '') ? '' : (b.label ?? ''),
        round: formatClock(round),
        total: formatClock(reps * round + Math.max(0, reps - 1) * rest),
        rest: rest > 0 ? formatClock(rest) : '',
        steps: b.elements!.map((c, child) => leafView(c, { index, child }, selection, units)),
        selected: samePath(top, selection),
      },
    };
  });
}

/** One bar of the profile chart. */
export interface SegmentView {
  path: BlockPath;
  purpose: Purpose;
  grow: number;
  height: number;
  clip: string;
  background: string;
  selected: boolean;
  detail: string;
  round: string;
}

/** Bars for every played leaf (repeats unrolled), scaled to the hardest effort. */
export function buildSegments(
  blocks: WorkoutBlock[],
  selection: BlockPath | null,
  units: BuilderUnits,
): { segments: SegmentView[]; scale: number; seconds: number } {
  let max = 0;
  forEachLeaf(blocks, (l) => {
    max = Math.max(max, l.intensityTarget ?? 0, l.intensityStart ?? 0, l.intensityEnd ?? 0);
  });
  const scale = Math.max(150, Math.ceil((max + 10) / 10) * 10);
  const segments: SegmentView[] = [];
  let seconds = 0;
  const push = (b: WorkoutBlock, path: BlockPath, round: string, groupSelected: boolean) => {
    const leg = units.legAt(path.index);
    const s = units.secondsOf(b);
    seconds += s;
    const ramp = isRamp(b);
    const from = ramp ? (b.intensityStart ?? 0) : (b.intensityTarget ?? 0);
    const to = ramp ? (b.intensityEnd ?? 0) : from;
    const hasTarget = purposeHasTarget(b) && (ramp || b.intensityTarget != null);
    const top = hasTarget
      ? Math.max(from, to)
      : b.type === 'FREE'
        ? 60
        : b.type === 'TRANSITION'
          ? 30
          : 10;
    const clip =
      ramp && top > 0
        ? `polygon(0 ${(1 - from / top) * 100}%, 100% ${(1 - to / top) * 100}%, 100% 100%, 0 100%)`
        : 'none';
    const ca = hasTarget ? units.colorOf(from, leg) : units.color(b, leg);
    const cb = hasTarget ? units.colorOf(to, leg) : ca;
    segments.push({
      path,
      purpose: purposeOf(b),
      grow: Math.max(s, 1),
      height: (Math.min(top, scale) / scale) * 100,
      clip,
      background: `linear-gradient(90deg, ${ca}, ${cb})`,
      selected: groupSelected || samePath(path, selection),
      detail: [amountText(b), targetLabel(b)].filter(Boolean).join(' · '),
      round,
    });
  };
  blocks.forEach((b, index) => {
    if (!isSet(b)) return push(b, { index, child: -1 }, '', false);
    const reps = b.repetitions ?? 1;
    const groupSelected = samePath({ index, child: -1 }, selection);
    for (let r = 0; r < reps; r++) {
      b.elements!.forEach((c, child) =>
        push(c, { index, child }, `${r + 1}/${reps}`, groupSelected),
      );
      const rest = b.restDurationSeconds ?? 0;
      if (rest > 0 && r < reps - 1) {
        const intensity = b.restIntensity ?? 0;
        const restLeaf: WorkoutBlock =
          intensity > 0
            ? {
                type: 'STEADY',
                label: 'Recovery',
                durationSeconds: rest,
                intensityTarget: intensity,
              }
            : { type: 'PAUSE', label: 'Rest', durationSeconds: rest };
        push(restLeaf, { index, child: -1 }, `${r + 1}/${reps}`, groupSelected);
      }
    }
  });
  return { segments, scale, seconds };
}
