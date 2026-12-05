import { flattenElements, WorkoutBlock } from '../../../../models/training.model';
import { blockColor, intensityToColor } from '../../../../services/zone-classification.service';
import {
  SetSpan,
  computeSetSpans,
  describeElement,
} from '../../../shared/workout-visualization/set-brackets.util';

/**
 * The landing-page demo session, written in the same notation the workout builder accepts.
 * The page is public (no account, no API), so {@link DEMO_SETS} holds what the backend parser
 * reads from this line; keep the two in step.
 */
export const DEMO_NOTATION =
  '15min45>75%@90 - 3x(1min110%@105-1min50%) - 5min60% - 2x(3x(2min105%-1min92%)-5min55%)' +
  ' - 8min85>100%@95 - 6x(140s88%@85-10s150%@110) - 6minF - 10min65>40%';

const ramp = (s: number, from: number, to: number, cadence?: number): WorkoutBlock => ({
  type: 'RAMP',
  label: `Ramp ${from}→${to}%`,
  durationSeconds: s,
  intensityStart: from,
  intensityEnd: to,
  cadenceTarget: cadence,
});
const work = (s: number, pct: number, cadence?: number, inSet = true): WorkoutBlock => ({
  type: inSet ? 'INTERVAL' : 'STEADY',
  label: `${inSet ? 'Interval' : 'Steady'} ${pct}%`,
  durationSeconds: s,
  intensityTarget: pct,
  cadenceTarget: cadence,
});
const repeat = (reps: number, elements: WorkoutBlock[]): WorkoutBlock => ({
  type: 'INTERVAL',
  label: `${reps}x`,
  repetitions: reps,
  elements,
});

/** {@link DEMO_NOTATION} as blocks, repeats kept as sets. */
export const DEMO_SETS: WorkoutBlock[] = [
  ramp(900, 45, 75, 90),
  repeat(3, [work(60, 110, 105), work(60, 50)]),
  work(300, 60, undefined, false),
  repeat(2, [repeat(3, [work(120, 105), work(60, 92)]), work(300, 55)]),
  ramp(480, 85, 100, 95),
  repeat(6, [work(140, 88, 85), work(10, 150, 110)]),
  { type: 'FREE', label: 'Free', durationSeconds: 360 },
  ramp(600, 65, 40),
];

/** The demo session block by block, repeats expanded. */
export const DEMO_BLOCKS: WorkoutBlock[] = flattenElements(DEMO_SETS);

/** Chart ceiling, in % of FTP (leaves headroom above neuromuscular bursts). */
export const PROFILE_MAX_PCT = 160;

/** Upper bound (inclusive) of Z1..Z6 in % of FTP (Coggan); anything above is Z7. */
const ZONE_CEILINGS = [55, 75, 90, 105, 120, 150];

/** Cadence lane range, in rpm. */
const RPM_MIN = 75;
const RPM_MAX = 115;

export interface ProfileBar {
  flex: number;
  heightPct: number;
  clipPath: string | null;
  zone: number;
  /** Bar colour from the app's intensity palette (same as the workout chart). */
  color: string;
  free: boolean;
  title: string;
  delayMs: number;
}

export interface CadenceSegment {
  flex: number;
  rpm: number | null;
  bottomPct: number;
  showLabel: boolean;
}

export interface ProfileTick {
  leftPct: number;
  label: string;
}

export interface ProfileSummary {
  durationSeconds: number;
  tss: number;
  intensity: number;
  workKj: number;
  aboveFtpSeconds: number;
  blockCount: number;
  setCount: number;
}

export function zoneOf(pct: number): number {
  const idx = ZONE_CEILINGS.findIndex((ceiling) => pct <= ceiling);
  return idx === -1 ? 7 : idx + 1;
}

/** Average % of FTP of a block — mirrors the parser's own estimate (FREE rides count as 55%). */
export function effectivePct(block: WorkoutBlock): number {
  if (block.intensityTarget != null) return block.intensityTarget;
  if (block.intensityStart != null && block.intensityEnd != null) {
    return (block.intensityStart + block.intensityEnd) / 2;
  }
  if (block.type === 'PAUSE') return 0;
  if (block.type === 'FREE') return 55;
  return 65;
}

export function formatClock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const totalSeconds = (blocks: WorkoutBlock[]) =>
  blocks.reduce((sum, b) => sum + (b.durationSeconds ?? 0), 0);

export function toBars(blocks: WorkoutBlock[]): ProfileBar[] {
  return blocks.map((block, i) => {
    const isRamp = block.intensityStart != null && block.intensityEnd != null;
    const start = isRamp ? block.intensityStart! : effectivePct(block);
    const end = isRamp ? block.intensityEnd! : start;
    const peak = Math.max(start, end);
    const clipPath =
      isRamp && peak > 0
        ? `polygon(0 ${(1 - start / peak) * 100}%, 100% ${(1 - end / peak) * 100}%, 100% 100%, 0 100%)`
        : null;
    const cadence = block.cadenceTarget ? ` · ${block.cadenceTarget} rpm` : '';
    return {
      flex: block.durationSeconds ?? 0,
      heightPct: (peak / PROFILE_MAX_PCT) * 100,
      clipPath,
      zone: zoneOf(effectivePct(block)),
      color: blockColor(block, 'CYCLING'),
      free: block.type === 'FREE',
      title: `${describeElement(block)}${cadence}`,
      delayMs: i * 18,
    };
  });
}

export function cadenceLane(blocks: WorkoutBlock[]): CadenceSegment[] {
  const total = totalSeconds(blocks);
  return blocks.map((block) => {
    const rpm = block.cadenceTarget ?? null;
    const clamped = rpm === null ? RPM_MIN : Math.min(Math.max(rpm, RPM_MIN), RPM_MAX);
    return {
      flex: block.durationSeconds ?? 0,
      rpm,
      bottomPct: ((clamped - RPM_MIN) / (RPM_MAX - RPM_MIN)) * 100,
      showLabel: rpm !== null && (block.durationSeconds ?? 0) / total >= 0.05,
    };
  });
}

/** One bracket per top-level repeat set, via the same helper the app's workout chart uses. */
export function setBrackets(sets: WorkoutBlock[]): SetSpan[] {
  return computeSetSpans(sets, (leaf) => leaf.durationSeconds ?? 0, 'CYCLING');
}

/** Legend swatches: each Coggan zone at its midpoint, coloured by the app's intensity palette. */
export const ZONE_LEGEND = [30, 65, 83, 98, 113, 135, 160].map((pct, i) => ({
  zone: i + 1,
  color: intensityToColor(pct, 'CYCLING'),
}));

export function timeTicks(blocks: WorkoutBlock[], everySeconds: number): ProfileTick[] {
  const total = totalSeconds(blocks);
  const ticks: ProfileTick[] = [];
  for (let t = 0; t < total; t += everySeconds) {
    const label = `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;
    ticks.push({ leftPct: (t / total) * 100, label });
  }
  return ticks;
}

/** Summary of a session given as sets (repeats kept), with load estimated from its % of FTP. */
export function summarize(sets: WorkoutBlock[], ftpWatts: number): ProfileSummary {
  const blocks = flattenElements(sets);
  const totalDurationSeconds = totalSeconds(blocks);
  const weighted = blocks.reduce(
    (sum, b) => sum + (b.durationSeconds ?? 0) * effectivePct(b) ** 2,
    0,
  );
  const estimatedIf =
    totalDurationSeconds > 0
      ? Math.round((Math.sqrt(weighted / totalDurationSeconds) / 100) * 100) / 100
      : 0;
  const countSets = (els: WorkoutBlock[]): number =>
    els.reduce((n, el) => n + (el.elements?.length ? 1 + countSets(el.elements) : 0), 0);
  return {
    durationSeconds: totalDurationSeconds,
    tss: Math.round((totalDurationSeconds / 3600) * estimatedIf * estimatedIf * 100),
    intensity: estimatedIf,
    workKj: blocks.reduce(
      (kj, b) => kj + ((effectivePct(b) / 100) * ftpWatts * (b.durationSeconds ?? 0)) / 1000,
      0,
    ),
    aboveFtpSeconds: blocks
      .filter((b) => effectivePct(b) >= 100)
      .reduce((sum, b) => sum + (b.durationSeconds ?? 0), 0),
    blockCount: blocks.length,
    setCount: countSets(sets),
  };
}
