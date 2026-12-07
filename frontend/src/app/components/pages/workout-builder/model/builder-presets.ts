import { WorkoutBlock } from '../../../../models/training.model';
import { cooldownPercent, warmupPercent } from '../../../../services/default-zones';
import { DEFAULT_LABEL, makeRepeat, Purpose } from './builder-blocks';

export type BuilderSport = 'CYCLING' | 'RUNNING' | 'SWIMMING' | 'BRICK';

const L = (
  purpose: Purpose,
  type: WorkoutBlock['type'],
  amount: { s?: number; m?: number },
  pct?: number,
  pctEnd?: number,
): WorkoutBlock => {
  const b: WorkoutBlock = { type, label: DEFAULT_LABEL[purpose] };
  if (amount.s) b.durationSeconds = amount.s;
  if (amount.m) b.distanceMeters = amount.m;
  if (type === 'RAMP') {
    b.intensityStart = pct;
    b.intensityEnd = pctEnd;
  } else if (pct != null) b.intensityTarget = pct;
  return b;
};

const swim = (sport: BuilderSport) => sport === 'SWIMMING';
const run = (sport: BuilderSport) => sport === 'RUNNING';

/**
 * Representative % per sport for the presets, on each sport's own scale (% FTP; % threshold-pace
 * or CSS *speed*, higher = faster), in line with Koval's default zones (`default-zones.json`): a run
 * jog is ~68% of threshold speed, not the 50% a recovery spin is on the bike, and nothing in the
 * pool sits below swim Z1 (80%). Brick uses the cycling values.
 */
const pct = (sport: BuilderSport) => {
  if (swim(sport)) {
    return {
      easy: cooldownPercent(sport),
      warmFrom: warmupPercent(sport),
      steady: 90,
      rampFrom: 84,
    };
  }
  if (run(sport)) {
    return {
      easy: cooldownPercent(sport),
      warmFrom: warmupPercent(sport),
      steady: 80,
      rampFrom: 75,
    };
  }
  return { easy: cooldownPercent(sport), warmFrom: 50, steady: 75, rampFrom: 60 };
};

/** Warm-up: a swim at the sport's warm-up %, otherwise a ramp from easy into Z2. */
const warmBlock = (s: BuilderSport, seconds: number) =>
  swim(s)
    ? L('WARMUP', 'WARMUP', { m: 400 }, warmupPercent(s))
    : L('WARMUP', 'RAMP', { s: seconds }, pct(s).warmFrom, run(s) ? 80 : 75);
/** Cool-down: a swim at the sport's cool-down %, otherwise a ramp back down to easy. */
const coolBlock = (s: BuilderSport) =>
  swim(s)
    ? L('COOLDOWN', 'COOLDOWN', { m: 200 }, cooldownPercent(s))
    : L('COOLDOWN', 'RAMP', { s: 600 }, run(s) ? 75 : 60, cooldownPercent(s) - (run(s) ? 0 : 5));

/** One-click building blocks of the add bar. Swim uses distances, the others time. */
export interface AddKind {
  key: 'WARMUP' | 'STEADY' | 'INTERVALS' | 'RAMP' | 'RECOVERY' | 'COOLDOWN' | 'REST' | 'TRANSITION';
  /** Representative intensity, for the chip's colour dot (null: neutral). */
  pct: number | null;
  make(sport: BuilderSport): WorkoutBlock[];
}

export const ADD_KINDS: AddKind[] = [
  {
    key: 'WARMUP',
    pct: 60,
    make: (s) => [warmBlock(s, 600)],
  },
  {
    key: 'STEADY',
    pct: 75,
    make: (s) => [L('STEADY', 'STEADY', swim(s) ? { m: 1000 } : { s: 1200 }, pct(s).steady)],
  },
  {
    key: 'INTERVALS',
    pct: 110,
    make: (s) => [
      swim(s)
        ? makeRepeat(6, [L('WORK', 'INTERVAL', { m: 100 }, 100), L('REST', 'PAUSE', { s: 20 })])
        : makeRepeat(4, [
            L('WORK', 'INTERVAL', { s: 240 }, 105),
            L('RECOVERY', 'STEADY', { s: 180 }, pct(s).easy),
          ]),
    ],
  },
  {
    key: 'RAMP',
    pct: 85,
    make: (s) => [L('STEADY', 'RAMP', swim(s) ? { m: 400 } : { s: 600 }, pct(s).rampFrom, 100)],
  },
  {
    key: 'RECOVERY',
    pct: 50,
    make: (s) => [L('RECOVERY', 'STEADY', swim(s) ? { m: 200 } : { s: 300 }, pct(s).easy)],
  },
  {
    key: 'REST',
    pct: null,
    make: () => [L('REST', 'PAUSE', { s: 60 })],
  },
  {
    key: 'COOLDOWN',
    pct: 45,
    make: (s) => [coolBlock(s)],
  },
  {
    key: 'TRANSITION',
    pct: null,
    make: () => [{ type: 'TRANSITION', label: DEFAULT_LABEL.TRANSITION, durationSeconds: 120 }],
  },
];

/** Add-bar entries offered for a sport (transitions only make sense in a brick). */
export function addKindsFor(sport: BuilderSport): AddKind[] {
  return ADD_KINDS.filter((k) => k.key !== 'TRANSITION' || sport === 'BRICK');
}

/** Whole workouts to start from. */
export interface BuilderTemplate {
  key: 'SWEET_SPOT' | 'VO2' | 'ENDURANCE' | 'BLANK';
  make(sport: BuilderSport): WorkoutBlock[];
}

const warm = (s: BuilderSport) => warmBlock(s, 900);
const cool = (s: BuilderSport) => coolBlock(s);

export const TEMPLATES: BuilderTemplate[] = [
  {
    key: 'SWEET_SPOT',
    make: (s) => [
      warm(s),
      swim(s)
        ? makeRepeat(4, [L('WORK', 'INTERVAL', { m: 300 }, 92), L('REST', 'PAUSE', { s: 30 })])
        : makeRepeat(3, [
            L('WORK', 'INTERVAL', { s: 600 }, 90),
            L('RECOVERY', 'STEADY', { s: 300 }, run(s) ? pct(s).easy : 55),
          ]),
      cool(s),
    ],
  },
  {
    key: 'VO2',
    make: (s) => [
      warm(s),
      swim(s)
        ? makeRepeat(8, [L('WORK', 'INTERVAL', { m: 50 }, 115), L('REST', 'PAUSE', { s: 20 })])
        : makeRepeat(5, [
            L('WORK', 'INTERVAL', { s: 180 }, run(s) ? 110 : 115),
            L('RECOVERY', 'STEADY', { s: 180 }, pct(s).easy),
          ]),
      cool(s),
    ],
  },
  {
    key: 'ENDURANCE',
    make: (s) => [
      warm(s),
      L('STEADY', 'STEADY', swim(s) ? { m: 2000 } : { s: 5400 }, swim(s) ? 88 : run(s) ? 80 : 70),
      cool(s),
    ],
  },
  { key: 'BLANK', make: () => [] },
];
