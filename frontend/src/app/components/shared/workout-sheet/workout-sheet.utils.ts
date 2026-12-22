import { isSet, Training, WorkoutBlock } from '../../../models/training.model';
import { User } from '../../../services/auth.service';
import { blockColor, blockColorIntensity } from '../../../services/zone-classification.service';
import { sportColor } from '../../../utils/sport-color.util';
import { zoneShares } from '../workout-visualization/zone-shares.util';
import { formatDuration, formatTimeHMS } from '../format/format.utils';
import { absoluteIntensity } from '../workout-visualization/workout-visualization.utils';
import { splitBrickLegs } from './brick-legs.utils';
import {
  formatKm,
  formatMeters,
  NEUTRAL,
  STROKE_COLORS,
  TRANSITION_COLOR,
} from './workout-sheet-format';
import {
  LegSport,
  SheetChartBar,
  SheetChartGroup,
  SheetCycle,
  SheetLine,
  SheetSection,
  SheetSectionKind,
  SheetSplit,
  WorkoutSheet,
} from './workout-sheet.model';

/** What the builder needs from the app: the athlete, block estimates and zones. */
export interface SheetContext {
  user: User | null;
  /** Estimated seconds and metres of one leaf block, done in `sport`. */
  estimate(block: WorkoutBlock, sport: LegSport): { seconds: number; meters: number };
  /** Label of the zone of an intensity percent, for the split bar of bike and run. */
  zoneOf(percent: number, sport: LegSport): string | null;
}

interface Measured {
  line: SheetLine;
  seconds: number;
  meters: number;
}

/** The block's own label; the builder stores the block type when none was typed. */
function ownLabel(block: WorkoutBlock): string {
  const label = block.label?.trim() ?? '';
  return label && label.toUpperCase() !== block.type ? label : '';
}

function peak(block: WorkoutBlock): number {
  if (block.type === 'RAMP') return Math.max(block.intensityStart ?? 0, block.intensityEnd ?? 0);
  return block.intensityTarget ?? 0;
}

function leafColor(block: WorkoutBlock, sport: LegSport): string {
  // A swim block with a stroke shows the stroke; without one it shows its intensity, like other sports.
  if (sport === 'SWIMMING' && block.strokeType) return STROKE_COLORS[block.strokeType];
  return blockColor(block, sport);
}

function amountOf(block: WorkoutBlock, sport: LegSport): string {
  if (block.distanceMeters) {
    return sport === 'SWIMMING' ? String(block.distanceMeters) : formatKm(block.distanceMeters);
  }
  return block.durationSeconds ? formatTimeHMS(block.durationSeconds) : '';
}

function targets(block: WorkoutBlock, sport: LegSport, user: User | null): [string, string] {
  if (block.type === 'PAUSE' || block.type === 'FREE' || block.type === 'TRANSITION') {
    return ['', ''];
  }
  if (block.type === 'RAMP') {
    const s = block.intensityStart ?? 0;
    const e = block.intensityEnd ?? 0;
    const a = absoluteIntensity(s, sport, user);
    const b = absoluteIntensity(e, sport, user);
    return [a && b ? `${a.split(' ')[0]} → ${b}` : '', s || e ? `${s} → ${e}%` : ''];
  }
  const t = block.intensityTarget ?? 0;
  return [absoluteIntensity(t, sport, user), t ? `${t}%` : ''];
}

function totals(sport: LegSport, seconds: number, meters: number, byDistance: boolean) {
  if (sport === 'SWIMMING') return { total: formatMeters(meters), totalSub: '' };
  if (sport === 'RUNNING' && byDistance) {
    return { total: formatKm(meters), totalSub: seconds ? `~${formatDuration(seconds)}` : '' };
  }
  const sub = sport === 'RUNNING' && meters ? `~${formatKm(meters)}` : '';
  return { total: formatDuration(seconds), totalSub: sub };
}

const NO_CYCLE: SheetCycle = { kind: 'NONE', time: '', restSeconds: null, restTarget: '' };

function measureLeaf(block: WorkoutBlock, sport: LegSport, ctx: SheetContext): Measured {
  const est = ctx.estimate(block, sport);
  const [target, targetPct] = targets(block, sport, ctx.user);
  const cycle: SheetCycle =
    sport === 'SWIMMING' && block.sendOffSeconds
      ? sendOffCycle(block.sendOffSeconds, est.seconds)
      : est.seconds
        ? {
            kind: 'CONTINUOUS',
            time: formatTimeHMS(est.seconds),
            restSeconds: null,
            restTarget: '',
          }
        : NO_CYCLE;
  const line: SheetLine = {
    reps: 1,
    amount: amountOf(block, sport),
    label: ownLabel(block),
    strokeKey: block.strokeType ? `STROKE.${block.strokeType}` : null,
    typeKey: `BLOCK_TYPE.${block.type}`,
    description: block.description ?? '',
    italic: block.strokeType === 'DRILL',
    color: leafColor(block, sport),
    target,
    targetPct,
    cycle,
    ...totals(sport, est.seconds, est.meters, !!block.distanceMeters),
    equipment: block.equipment ?? [],
    cadence: block.cadenceTarget ?? null,
    children: [],
  };
  return { line, seconds: est.seconds, meters: est.meters };
}

function sendOffCycle(sendOff: number, swimSeconds: number): SheetCycle {
  return {
    kind: 'SENDOFF',
    time: formatTimeHMS(sendOff),
    restSeconds: swimSeconds > 0 ? Math.round(sendOff - swimSeconds) : null,
    restTarget: '',
  };
}

/** One element (leaf or set) as a line, with its estimated time and distance. */
export function measureElement(el: WorkoutBlock, sport: LegSport, ctx: SheetContext): Measured {
  if (!isSet(el)) return measureLeaf(el, sport, ctx);
  const reps = el.repetitions ?? 1;
  const kids = el.elements!.map((c) => measureElement(c, sport, ctx));
  const workSeconds = kids.reduce((a, k) => a + k.seconds, 0);
  const meters = reps * kids.reduce((a, k) => a + k.meters, 0);
  const rest = el.restDurationSeconds ?? 0;
  const leaf = kids.length === 1 && !isSet(el.elements![0]) ? el.elements![0] : null;
  const sendOff = sport === 'SWIMMING' ? leaf?.sendOffSeconds : undefined;
  const seconds = sendOff ? reps * sendOff : reps * workSeconds + (reps - 1) * rest;
  const restCycle: SheetCycle = rest
    ? {
        kind: 'REST',
        time: formatTimeHMS(rest),
        restSeconds: rest,
        restTarget: absoluteIntensity(el.restIntensity, sport, ctx.user),
      }
    : NO_CYCLE;
  const sum = totals(sport, seconds, meters, !!leaf?.distanceMeters);
  if (leaf) {
    const cycle = sendOff ? sendOffCycle(sendOff, kids[0].seconds) : restCycle;
    return { line: { ...kids[0].line, reps, cycle, ...sum }, seconds, meters };
  }
  const line: SheetLine = {
    reps,
    amount: '',
    label: ownLabel(el),
    strokeKey: null,
    typeKey: `BLOCK_TYPE.${el.type ?? 'SET'}`,
    description: el.description ?? '',
    italic: false,
    color: kids[0]?.line.color ?? NEUTRAL,
    target: '',
    targetPct: '',
    cycle: restCycle,
    ...sum,
    equipment: [],
    cadence: null,
    children: kids.map((k) => k.line),
  };
  return { line, seconds, meters };
}

function sectionKind(el: WorkoutBlock): SheetSectionKind {
  // A ramp is stored without its purpose: only its label tells a warm-up from the main set.
  const label = el.type === 'RAMP' ? (el.label ?? '').trim() : '';
  if (el.type === 'WARMUP' || /^(warm|échauf)/i.test(label)) return 'WARMUP';
  if (el.type === 'COOLDOWN' || /^(cool|retour au calme)/i.test(label)) return 'COOLDOWN';
  return 'MAIN';
}

function sectionMeta(sport: LegSport | null, seconds: number, meters: number): string {
  if (sport === 'SWIMMING') return `${formatMeters(meters)} · ~${formatDuration(seconds)}`;
  if (sport === 'RUNNING' && meters) return `${formatDuration(seconds)} · ~${formatKm(meters)}`;
  return sport ? formatDuration(seconds) : formatTimeHMS(seconds);
}

/** Walks an element in execution order, calling `leaf` per repeat and `rest` between repeats. */
function walk(
  el: WorkoutBlock,
  leaf: (b: WorkoutBlock) => void,
  rest: (seconds: number, intensity: number) => void,
): void {
  if (!isSet(el)) {
    leaf(el);
    return;
  }
  const reps = el.repetitions ?? 1;
  for (let i = 0; i < reps; i++) {
    el.elements!.forEach((c) => walk(c, leaf, rest));
    if (i < reps - 1 && el.restDurationSeconds) rest(el.restDurationSeconds, el.restIntensity ?? 0);
  }
}

/** A bar as high as the ramp's peak, cut along the ramp: up for a warm-up, down for a cool-down. */
function rampPath(b: WorkoutBlock, top: number): string {
  const y = (pct?: number) => `${Math.round((1 - (pct ?? 0) / top) * 100)}%`;
  return `polygon(0 ${y(b.intensityStart)}, 100% ${y(b.intensityEnd)}, 100% 100%, 0 100%)`;
}

function chartGroup(
  el: WorkoutBlock,
  line: SheetLine,
  sport: LegSport,
  ctx: SheetContext,
  max: number,
  brick: boolean,
): SheetChartGroup {
  const bars: SheetChartBar[] = [];
  const height = (pct: number) => Math.max(6, Math.min(100, (pct / max) * 100));
  walk(
    el,
    (b) => {
      if (sport === 'SWIMMING' && b.type === 'PAUSE') return;
      const est = ctx.estimate(b, sport);
      const weight = sport === 'SWIMMING' && !brick ? est.meters : est.seconds;
      const top = peak(b);
      const clipPath = b.type === 'RAMP' && top > 0 ? rampPath(b, top) : 'none';
      const color = brick ? sportColor(sport) : leafColor(b, sport);
      if (weight > 0) bars.push({ weight, heightPct: height(top), color, clipPath });
    },
    (seconds, intensity) => {
      if (sport === 'SWIMMING') return;
      const color =
        intensity > 0
          ? blockColor({ type: 'STEADY', intensityTarget: intensity, label: '' }, sport)
          : NEUTRAL;
      bars.push({ weight: seconds, heightPct: height(intensity), color, clipPath: 'none' });
    },
  );
  const amount = line.amount || '';
  const label = line.reps > 1 ? `${line.reps}×${amount}` : amount;
  return { weight: bars.reduce((a, b) => a + b.weight, 0), label, bars };
}

function splitFor(blocks: WorkoutBlock[], sport: LegSport, ctx: SheetContext): SheetSplit[] {
  if (sport === 'SWIMMING') return splitByStroke(blocks, ctx);
  const parts: { zone: string; percent: number; seconds: number }[] = [];
  const add = (percent: number, seconds: number) => {
    const zone = ctx.zoneOf(percent, sport);
    if (zone && seconds > 0) parts.push({ zone, percent, seconds });
  };
  for (const el of blocks) {
    walk(
      el,
      (b) => add(blockColorIntensity(b) ?? 0, ctx.estimate(b, sport).seconds),
      (seconds, intensity) => add(intensity, seconds),
    );
  }
  return zoneShares(parts, sport).map((z) => ({
    key: '',
    label: z.label,
    color: z.color,
    value: z.seconds,
    display: formatDuration(z.seconds),
  }));
}

function splitByStroke(blocks: WorkoutBlock[], ctx: SheetContext): SheetSplit[] {
  const acc = new Map<string, SheetSplit>();
  const swim = (b: WorkoutBlock) => {
    if (b.type === 'TRANSITION' || b.type === 'PAUSE') return;
    const key = b.strokeType ? `STROKE.${b.strokeType}` : 'WORKOUT_SHEET.STROKE_UNSPECIFIED';
    const color = b.strokeType ? STROKE_COLORS[b.strokeType] : NEUTRAL;
    const cur = acc.get(key) ?? { key, label: '', color, value: 0, display: '' };
    cur.value += ctx.estimate(b, 'SWIMMING').meters;
    acc.set(key, cur);
  };
  blocks.forEach((el) => walk(el, swim, () => undefined));
  return [...acc.values()]
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value)
    .map((s) => ({ ...s, display: formatMeters(s.value) }));
}

/** Builds the sport-aware read model of a workout: sections of set lines, split bar and chart. */
export function buildWorkoutSheet(training: Training, ctx: SheetContext): WorkoutSheet {
  const blocks = training.blocks ?? [];
  const brick = training.sportType === 'BRICK';
  const segments = brick
    ? splitBrickLegs(blocks)
    : [{ sport: training.sportType as LegSport, transition: null, blocks }];
  let max = 100;
  blocks.forEach((b) =>
    walk(
      b,
      (l) => (max = Math.max(max, peak(l))),
      () => undefined,
    ),
  );
  max *= 1.05;

  const sections: SheetSection[] = [];
  const chart: SheetChartGroup[] = [];
  const legs: WorkoutSheet['legs'] = [];
  for (const seg of segments) {
    if (seg.transition) {
      const secs = seg.blocks[0].durationSeconds ?? 0;
      const line = measureLeaf(seg.blocks[0], 'CYCLING', ctx).line;
      sections.push({
        kind: 'TRANSITION',
        legSport: null,
        color: TRANSITION_COLOR,
        seconds: secs,
        meters: 0,
        meta: sectionMeta(null, secs, 0),
        lines: [{ ...line, label: line.label || seg.transition, color: TRANSITION_COLOR }],
      });
      if (secs)
        chart.push({
          weight: secs,
          label: '',
          bars: [{ weight: secs, heightPct: 8, color: TRANSITION_COLOR, clipPath: 'none' }],
        });
      continue;
    }
    const sport = seg.sport!;
    const leg = brick ? newSection('LEG', sport, sportColor(sport)) : null;
    if (leg) sections.push(leg);
    for (const el of seg.blocks) {
      const m = measureElement(el, sport, ctx);
      chart.push(chartGroup(el, m.line, sport, ctx, max, brick));
      let target = leg;
      if (!target) {
        const last = sections[sections.length - 1];
        const kind = sectionKind(el);
        target = last?.kind === kind ? last : newSection(kind, null, m.line.color);
        if (target !== last) sections.push(target);
      }
      target.lines.push(m.line);
      target.seconds += m.seconds;
      target.meters += m.meters;
    }
    if (leg) legs.push({ sport, seconds: leg.seconds, meters: leg.meters });
  }
  sections.forEach(
    (s) =>
      (s.meta = sectionMeta(
        s.legSport ?? (brick ? null : (training.sportType as LegSport)),
        s.seconds,
        s.meters,
      )),
  );

  const main = sections.filter((s) => s.kind === 'MAIN' || s.kind === 'LEG');
  const split = brick
    ? legs.map((l) => ({
        key: `SPORT.${l.sport}`,
        label: '',
        color: sportColor(l.sport),
        value: l.seconds,
        display: formatDuration(l.seconds),
      }))
    : splitFor(blocks, training.sportType as LegSport, ctx);
  const leaves = blocks.filter((b) => !isSet(b));
  const byDistance = leaves.filter((b) => b.distanceMeters).length > leaves.length / 2;
  return {
    sport: training.sportType,
    heroMode:
      training.sportType === 'SWIMMING' || (training.sportType === 'RUNNING' && byDistance)
        ? 'DISTANCE'
        : 'DURATION',
    totalSeconds: sections.reduce((a, s) => a + s.seconds, 0),
    totalMeters: sections.reduce((a, s) => a + s.meters, 0),
    mainSeconds: main.reduce((a, s) => a + s.seconds, 0),
    mainMeters: main.reduce((a, s) => a + s.meters, 0),
    sections,
    split,
    chart,
    legs,
  };
}

function newSection(
  kind: SheetSectionKind,
  legSport: LegSport | null,
  color: string,
): SheetSection {
  return { kind, legSport, color, seconds: 0, meters: 0, meta: '', lines: [] };
}
