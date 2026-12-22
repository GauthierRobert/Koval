import { isSet, WorkoutBlock } from '../../../../models/training.model';
import { cooldownPercent, warmupPercent } from '../../../../services/default-zones';
import { DEFAULT_LABEL, makeRepeat, Purpose } from './builder-blocks';
import { BuilderSport } from './builder-presets';

/** The pictures of the shape deck. Each one inserts ready-to-edit blocks. */
export type ShapeKey =
  | 'RAMP_UP'
  | 'STEADY'
  | 'INTERVALS'
  | 'OVER_UNDER'
  | 'PYRAMID'
  | 'BUILD'
  | 'SPRINTS'
  | 'STRIDES'
  | 'HILLS'
  | 'EASY'
  | 'FREE'
  | 'KICK'
  | 'DRILL'
  | 'PULL'
  | 'REST'
  | 'TRANSITION'
  | 'RAMP_DOWN';

export interface BuilderShape {
  key: ShapeKey;
  make(): WorkoutBlock[];
}

type Amount = { s?: number; m?: number };

const block = (
  purpose: Purpose,
  type: WorkoutBlock['type'],
  amount: Amount,
  pct?: number,
  extra: Partial<WorkoutBlock> = {},
): WorkoutBlock => {
  const b: WorkoutBlock = { type, label: DEFAULT_LABEL[purpose], ...extra };
  if (amount.s) b.durationSeconds = amount.s;
  if (amount.m) b.distanceMeters = amount.m;
  if (pct != null) b.intensityTarget = pct;
  return b;
};

const ramp = (label: string, amount: Amount, from: number, to: number): WorkoutBlock => ({
  ...block('STEADY', 'RAMP', amount),
  label,
  intensityStart: from,
  intensityEnd: to,
});

const work = (amount: Amount, pct: number, extra?: Partial<WorkoutBlock>) =>
  block('WORK', 'INTERVAL', amount, pct, extra);
const easy = (amount: Amount, pct: number) => block('RECOVERY', 'STEADY', amount, pct);
const rest = (s: number) => block('REST', 'PAUSE', { s });

/** 1-2-3-2-1 style ladder with a recovery between the efforts. */
function ladder(efforts: WorkoutBlock[], between: () => WorkoutBlock): WorkoutBlock[] {
  return efforts.flatMap((e, i) => (i < efforts.length - 1 ? [e, between()] : [e]));
}

const shape = (key: ShapeKey, make: () => WorkoutBlock[]): BuilderShape => ({ key, make });

function cyclingShapes(brick: boolean): BuilderShape[] {
  const e = cooldownPercent('CYCLING');
  return [
    shape('RAMP_UP', () => [ramp(DEFAULT_LABEL.WARMUP, { s: 600 }, 50, 75)]),
    shape('STEADY', () => [block('STEADY', 'STEADY', { s: 1200 }, 75)]),
    shape('INTERVALS', () => [makeRepeat(5, [work({ s: 180 }, 115), easy({ s: 180 }, e)])]),
    shape('OVER_UNDER', () => [makeRepeat(4, [work({ s: 120 }, 95), work({ s: 60 }, 108)])]),
    shape('PYRAMID', () =>
      ladder(
        [1, 2, 3, 2, 1].map((m) => work({ s: m * 60 }, 110)),
        () => easy({ s: 60 }, e),
      ),
    ),
    brick
      ? shape('TRANSITION', () => [
          { type: 'TRANSITION', label: DEFAULT_LABEL.TRANSITION, durationSeconds: 120 },
        ])
      : shape('BUILD', () => [80, 90, 100].map((p) => block('STEADY', 'STEADY', { s: 300 }, p))),
    shape('SPRINTS', () => [makeRepeat(6, [work({ s: 20 }, 170), easy({ s: 100 }, e)])]),
    shape('EASY', () => [easy({ s: 300 }, e)]),
    shape('FREE', () => [block('FREE', 'FREE', { s: 900 })]),
    shape('RAMP_DOWN', () => [ramp(DEFAULT_LABEL.COOLDOWN, { s: 600 }, 70, 45)]),
  ];
}

function runningShapes(): BuilderShape[] {
  const e = cooldownPercent('RUNNING');
  return [
    shape('RAMP_UP', () => [ramp(DEFAULT_LABEL.WARMUP, { s: 600 }, warmupPercent('RUNNING'), 84)]),
    shape('STEADY', () => [block('STEADY', 'STEADY', { m: 5000 }, 86)]),
    shape('INTERVALS', () => [makeRepeat(6, [work({ m: 800 }, 103), easy({ s: 120 }, e)])]),
    shape('OVER_UNDER', () => [makeRepeat(3, [work({ s: 180 }, 95), work({ s: 60 }, 104)])]),
    shape('PYRAMID', () =>
      ladder(
        [1, 2, 3, 2, 1].map((m) => work({ s: m * 60 }, 104)),
        () => easy({ s: 60 }, e),
      ),
    ),
    shape('HILLS', () => [makeRepeat(8, [work({ s: 45 }, 108), easy({ s: 90 }, e)])]),
    shape('STRIDES', () => [makeRepeat(6, [work({ s: 20 }, 115), easy({ s: 60 }, e)])]),
    shape('EASY', () => [easy({ s: 600 }, e)]),
    shape('FREE', () => [block('FREE', 'FREE', { s: 1200 })]),
    shape('RAMP_DOWN', () => [ramp(DEFAULT_LABEL.COOLDOWN, { s: 600 }, 84, e)]),
  ];
}

function swimmingShapes(): BuilderShape[] {
  const e = cooldownPercent('SWIMMING');
  const w = warmupPercent('SWIMMING');
  return [
    shape('RAMP_UP', () => [
      { ...ramp(DEFAULT_LABEL.WARMUP, { m: 400 }, w, 88), strokeType: 'CHOICE' },
    ]),
    shape('STEADY', () => [block('STEADY', 'STEADY', { m: 400 }, 88)]),
    shape('INTERVALS', () => [
      makeRepeat(8, [work({ m: 100 }, 100, { sendOffSeconds: 110 }), rest(15)]),
    ]),
    shape('PYRAMID', () =>
      ladder(
        [50, 100, 150, 100, 50].map((m) => work({ m }, 95)),
        () => rest(15),
      ),
    ),
    shape('BUILD', () => [85, 92, 100].map((p) => block('STEADY', 'STEADY', { m: 100 }, p))),
    shape('KICK', () => [
      block('STEADY', 'STEADY', { m: 200 }, 85, { strokeType: 'KICK', equipment: ['KICKBOARD'] }),
    ]),
    shape('DRILL', () => [block('STEADY', 'STEADY', { m: 200 }, w, { strokeType: 'DRILL' })]),
    shape('PULL', () => [
      block('STEADY', 'STEADY', { m: 400 }, 88, {
        strokeType: 'PULL',
        equipment: ['PULL_BUOY', 'PADDLES'],
      }),
    ]),
    shape('REST', () => [rest(60)]),
    shape('RAMP_DOWN', () => [
      { ...ramp(DEFAULT_LABEL.COOLDOWN, { m: 200 }, 88, e), strokeType: 'CHOICE' },
    ]),
  ];
}

/** The ten shapes offered for a sport (a brick swaps "Build" for a transition). */
export function shapesFor(sport: BuilderSport): BuilderShape[] {
  if (sport === 'RUNNING') return runningShapes();
  if (sport === 'SWIMMING') return swimmingShapes();
  return cyclingShapes(sport === 'BRICK');
}

export function shapeByKey(sport: BuilderSport, key: string): BuilderShape | null {
  return shapesFor(sport).find((s) => s.key === key) ?? null;
}

// ── Pictogram ─────────────────────────────────────────────────────────

/** Pictograms are drawn in a 56×32 box: x from 2 to 54, the baseline at y = 30. */
const LEFT = 2;
const WIDTH = 52;
const BASE = 30;
const HEIGHT = 26;

export interface ShapeIcon {
  d: string;
  /** Intensity the colour comes from (the hardest target), or null for an untargeted block. */
  pct: number | null;
}

/** Height (percent) drawn for blocks without a target. */
const NO_TARGET_PCT: Partial<Record<WorkoutBlock['type'], number>> = {
  FREE: 45,
  TRANSITION: 20,
  PAUSE: 8,
};

function leafPcts(b: WorkoutBlock): [number, number] | null {
  if (b.type === 'RAMP') return [b.intensityStart ?? 0, b.intensityEnd ?? 0];
  if (b.intensityTarget != null && !(b.type in NO_TARGET_PCT)) {
    return [b.intensityTarget, b.intensityTarget];
  }
  return null;
}

/**
 * A silhouette of the blocks: one bar (or slope) per played block, as wide as its share of the
 * time and as high as its intensity. Repeats show at most three rounds so the picture stays legible.
 */
export function shapeIcon(
  blocks: WorkoutBlock[],
  secondsOf: (b: WorkoutBlock) => number,
  scale = 170,
): ShapeIcon {
  const leaves: WorkoutBlock[] = [];
  for (const b of blocks) {
    const rounds = isSet(b) ? Math.min(b.repetitions ?? 1, 3) : 1;
    for (let r = 0; r < rounds; r++) leaves.push(...(isSet(b) ? b.elements! : [b]));
  }
  if (!leaves.length) return { d: '', pct: null };
  const secs = leaves.map((l) => Math.max(1, secondsOf(l)));
  const total = secs.reduce((a, s) => a + s, 0);
  const gap = leaves.length > 1 ? 1 : 0;
  const usable = WIDTH - gap * (leaves.length - 1);
  const y = (pct: number) => +(BASE - (Math.min(pct, scale) / scale) * HEIGHT).toFixed(1);
  let x = LEFT;
  let top: number | null = null;
  const d = leaves
    .map((l, i) => {
      const x2 = x + Math.max(1.5, (secs[i] / total) * usable);
      const [a, b] = leafPcts(l) ?? [NO_TARGET_PCT[l.type] ?? 45, NO_TARGET_PCT[l.type] ?? 45];
      if (leafPcts(l)) top = Math.max(top ?? 0, a, b);
      const X = x.toFixed(1);
      const X2 = x2.toFixed(1);
      x = x2 + gap;
      return `M${X} ${y(a)} L${X2} ${y(b)} L${X2} ${BASE} L${X} ${BASE} Z`;
    })
    .join(' ');
  return { d, pct: top };
}
