/** One block of the demo session: duration in seconds, power as % of FTP (ramps go start → end). */
export interface ProfileBlock {
  seconds: number;
  start: number;
  end?: number;
  /** Marks the blocks of the main set, bracketed by the annotation above the chart. */
  main?: boolean;
}

export interface ProfileBar {
  flex: number;
  heightPct: number;
  clipPath: string | null;
  zone: number;
  title: string;
  delayMs: number;
}

export interface ProfileTick {
  leftPct: number;
  label: string;
}

/** Chart ceiling, in % of FTP. */
export const PROFILE_MAX_PCT = 120;

/** Upper bound (inclusive) of Z1..Z4 in % of FTP; anything above is Z5. */
const ZONE_CEILINGS = [55, 75, 90, 105];

const intervalSet = (reps: number, on: number, onPct: number, off: number, offPct: number) =>
  Array.from({ length: reps }, () => [
    { seconds: on, start: onPct, main: true },
    { seconds: off, start: offPct, main: true },
  ]).flat();

/** Threshold 4×8′: ramp warm-up, opener, main set, sweet-spot block, ramp cool-down. */
export const DEMO_SESSION: ProfileBlock[] = [
  { seconds: 720, start: 45, end: 75 },
  { seconds: 180, start: 62 },
  ...intervalSet(4, 480, 105, 240, 55),
  { seconds: 600, start: 88 },
  { seconds: 600, start: 65, end: 45 },
];

export function zoneOf(pct: number): number {
  const idx = ZONE_CEILINGS.findIndex((ceiling) => pct <= ceiling);
  return idx === -1 ? 5 : idx + 1;
}

/** Mean of power² over a linear ramp from a to b (exact for the straight line). */
function meanSquare(block: ProfileBlock): number {
  const a = block.start;
  const b = block.end ?? block.start;
  return (a * a + a * b + b * b) / 3;
}

export function formatClock(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  const mm = String(m).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

/** Intensity factor from the quadratic mean of block power (a close stand-in for NP on a plan). */
export function intensityFactor(blocks: ProfileBlock[]): number {
  const total = blocks.reduce((sum, b) => sum + b.seconds, 0);
  const weighted = blocks.reduce((sum, b) => sum + b.seconds * meanSquare(b), 0);
  return Math.sqrt(weighted / total) / 100;
}

export function trainingStressScore(blocks: ProfileBlock[]): number {
  const hours = blocks.reduce((sum, b) => sum + b.seconds, 0) / 3600;
  const intensity = intensityFactor(blocks);
  return hours * intensity * intensity * 100;
}

export function toBars(blocks: ProfileBlock[]): ProfileBar[] {
  return blocks.map((block, i) => {
    const end = block.end ?? block.start;
    const peak = Math.max(block.start, end);
    const clipPath =
      block.end === undefined
        ? null
        : `polygon(0 ${(1 - block.start / peak) * 100}%, 100% ${(1 - end / peak) * 100}%, 100% 100%, 0 100%)`;
    const range = block.end === undefined ? `${block.start}%` : `${block.start}→${end}%`;
    return {
      flex: block.seconds,
      heightPct: (peak / PROFILE_MAX_PCT) * 100,
      clipPath,
      zone: zoneOf((block.start + end) / 2),
      title: `${formatClock(block.seconds)} @ ${range}`,
      delayMs: i * 28,
    };
  });
}

/** Left offset and width (in % of the session) of the main-set bracket, ending on its last effort. */
export function mainSetSpan(blocks: ProfileBlock[]): { leftPct: number; widthPct: number } {
  const total = blocks.reduce((sum, b) => sum + b.seconds, 0);
  const first = blocks.findIndex((b) => b.main);
  const lastEffort = blocks.reduce((idx, b, i) => (b.main && b.start > 100 ? i : idx), first);
  const before = blocks.slice(0, first).reduce((sum, b) => sum + b.seconds, 0);
  const through = blocks.slice(first, lastEffort + 1).reduce((sum, b) => sum + b.seconds, 0);
  return { leftPct: (before / total) * 100, widthPct: (through / total) * 100 };
}

export function timeTicks(blocks: ProfileBlock[], everySeconds: number): ProfileTick[] {
  const total = blocks.reduce((sum, b) => sum + b.seconds, 0);
  const ticks: ProfileTick[] = [];
  for (let t = 0; t < total; t += everySeconds) {
    const label = `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;
    ticks.push({ leftPct: (t / total) * 100, label });
  }
  return ticks;
}
