import { WorkoutBlock } from '../../../../models/training.model';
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
    make: (s) => [
      swim(s) ? L('WARMUP', 'WARMUP', { m: 400 }, 60) : L('WARMUP', 'RAMP', { s: 600 }, 50, 75),
    ],
  },
  {
    key: 'STEADY',
    pct: 75,
    make: (s) => [L('STEADY', 'STEADY', swim(s) ? { m: 1000 } : { s: 1200 }, 75)],
  },
  {
    key: 'INTERVALS',
    pct: 110,
    make: (s) => [
      swim(s)
        ? makeRepeat(6, [L('WORK', 'INTERVAL', { m: 100 }, 100), L('REST', 'PAUSE', { s: 20 })])
        : makeRepeat(4, [
            L('WORK', 'INTERVAL', { s: 240 }, 105),
            L('RECOVERY', 'STEADY', { s: 180 }, 50),
          ]),
    ],
  },
  {
    key: 'RAMP',
    pct: 85,
    make: (s) => [L('STEADY', 'RAMP', swim(s) ? { m: 400 } : { s: 600 }, 60, 100)],
  },
  {
    key: 'RECOVERY',
    pct: 50,
    make: (s) => [L('RECOVERY', 'STEADY', swim(s) ? { m: 200 } : { s: 300 }, 50)],
  },
  {
    key: 'REST',
    pct: null,
    make: () => [L('REST', 'PAUSE', { s: 60 })],
  },
  {
    key: 'COOLDOWN',
    pct: 45,
    make: (s) => [
      swim(s)
        ? L('COOLDOWN', 'COOLDOWN', { m: 200 }, 55)
        : L('COOLDOWN', 'RAMP', { s: 600 }, 60, 45),
    ],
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

const warm = (s: BuilderSport) =>
  swim(s) ? L('WARMUP', 'WARMUP', { m: 400 }, 60) : L('WARMUP', 'RAMP', { s: 900 }, 50, 75);
const cool = (s: BuilderSport) =>
  swim(s) ? L('COOLDOWN', 'COOLDOWN', { m: 200 }, 55) : L('COOLDOWN', 'RAMP', { s: 600 }, 60, 45);

export const TEMPLATES: BuilderTemplate[] = [
  {
    key: 'SWEET_SPOT',
    make: (s) => [
      warm(s),
      swim(s)
        ? makeRepeat(4, [L('WORK', 'INTERVAL', { m: 300 }, 92), L('REST', 'PAUSE', { s: 30 })])
        : makeRepeat(3, [
            L('WORK', 'INTERVAL', { s: 600 }, 90),
            L('RECOVERY', 'STEADY', { s: 300 }, 55),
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
            L('WORK', 'INTERVAL', { s: 180 }, 115),
            L('RECOVERY', 'STEADY', { s: 180 }, 50),
          ]),
      cool(s),
    ],
  },
  {
    key: 'ENDURANCE',
    make: (s) => [
      warm(s),
      L('STEADY', 'STEADY', swim(s) ? { m: 2000 } : { s: 5400 }, swim(s) ? 88 : 70),
      cool(s),
    ],
  },
  { key: 'BLANK', make: () => [] },
];
