import {
  WorkoutBlock,
  parseNotation,
  parseNotationToSets,
} from '../../../../services/workout-notation-parser';

/**
 * The landing-page demo session, written in the same notation the workout builder accepts.
 * Everything on the chart is derived from this one line by the app's own parser.
 */
export const DEMO_NOTATION =
  '15min45>75%@90 - 3x(1min110%@105-1min50%) - 5min60% - 2x(3x(2min105%-1min92%)-5min55%)' +
  ' - 8min85>100%@95 - 6x(140s88%@85-10s150%@110) - 6minF - 10min65>40%';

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

export interface SetBracket {
  leftPct: number;
  widthPct: number;
  label: string;
  /** Alternating label row so neighbouring set labels never collide. */
  row: number;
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

/** Compact duration in workout shorthand: 10″, 2′, 2′20″. */
export function formatShort(seconds: number): string {
  if (seconds < 60) return `${seconds}″`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s === 0 ? `${m}′` : `${m}′${s}″`;
}

/** Human-readable label for a block or (nested) set: `2 × (3 × (2′ 105%, 1′ 92%), 5′ 55%)`. */
export function describeElement(el: WorkoutBlock): string {
  if (el.repetitions && el.elements?.length) {
    return `${el.repetitions} × (${el.elements.map(describeElement).join(', ')})`;
  }
  const d = formatShort(el.durationSeconds ?? 0);
  if (el.type === 'FREE') return `${d} free`;
  if (el.type === 'PAUSE') return `${d} rest`;
  if (el.intensityStart != null && el.intensityEnd != null) {
    return `${d} ${el.intensityStart}→${el.intensityEnd}%`;
  }
  return `${d} ${el.intensityTarget ?? effectivePct(el)}%`;
}

function elementSeconds(el: WorkoutBlock): number {
  if (el.repetitions && el.elements?.length) {
    return el.repetitions * el.elements.reduce((sum, child) => sum + elementSeconds(child), 0);
  }
  return el.durationSeconds ?? 0;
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

/** One bracket per top-level repeat set, positioned over the time it covers. */
export function setBrackets(sets: WorkoutBlock[]): SetBracket[] {
  const total = sets.reduce((sum, el) => sum + elementSeconds(el), 0);
  const brackets: SetBracket[] = [];
  let offset = 0;
  for (const el of sets) {
    const seconds = elementSeconds(el);
    if (el.repetitions && el.elements?.length) {
      brackets.push({
        leftPct: (offset / total) * 100,
        widthPct: (seconds / total) * 100,
        label: describeElement(el),
        row: brackets.length % 2,
      });
    }
    offset += seconds;
  }
  return brackets;
}

export function timeTicks(blocks: WorkoutBlock[], everySeconds: number): ProfileTick[] {
  const total = totalSeconds(blocks);
  const ticks: ProfileTick[] = [];
  for (let t = 0; t < total; t += everySeconds) {
    const label = `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;
    ticks.push({ leftPct: (t / total) * 100, label });
  }
  return ticks;
}

export function summarize(notation: string, ftpWatts: number): ProfileSummary {
  const { blocks, totalDurationSeconds, estimatedIf, estimatedTss } = parseNotation(notation);
  const countSets = (els: WorkoutBlock[]): number =>
    els.reduce((n, el) => n + (el.elements?.length ? 1 + countSets(el.elements) : 0), 0);
  return {
    durationSeconds: totalDurationSeconds,
    tss: estimatedTss,
    intensity: estimatedIf,
    workKj: blocks.reduce(
      (kj, b) => kj + ((effectivePct(b) / 100) * ftpWatts * (b.durationSeconds ?? 0)) / 1000,
      0,
    ),
    aboveFtpSeconds: blocks
      .filter((b) => effectivePct(b) >= 100)
      .reduce((sum, b) => sum + (b.durationSeconds ?? 0), 0),
    blockCount: blocks.length,
    setCount: countSets(parseNotationToSets(notation)),
  };
}
