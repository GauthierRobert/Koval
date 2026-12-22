import { describe, expect, it } from 'vitest';
import { Training, WorkoutBlock } from '../../../models/training.model';
import { User } from '../../../services/auth.service';
import { splitBrickLegs } from './brick-legs.utils';
import { LegSport } from './workout-sheet.model';
import { buildWorkoutSheet, SheetContext } from './workout-sheet.utils';

const user = { ftp: 250, functionalThresholdPace: 250, criticalSwimSpeed: 105 } as User;

/** Speeds from the athlete's thresholds, scaled linearly with intensity. */
const ctx: SheetContext = {
  user,
  estimate: (b: WorkoutBlock, sport: LegSport) => {
    const pct = (b.intensityTarget ?? 60) / 100;
    const secPerM =
      sport === 'SWIMMING' ? 1.05 / pct : sport === 'RUNNING' ? 0.25 / pct : 0.12 / pct;
    const seconds = b.durationSeconds ?? Math.round((b.distanceMeters ?? 0) * secPerM);
    const meters = b.distanceMeters ?? (sport === 'CYCLING' ? 0 : Math.round(seconds / secPerM));
    return { seconds, meters };
  },
  zoneOf: (pct) => (pct > 0 ? (pct > 90 ? 'Z4' : 'Z1') : null),
};

const training = (sportType: Training['sportType'], blocks: WorkoutBlock[]): Training =>
  ({ id: 't', title: 'T', description: '', sportType, blocks }) as Training;

describe('buildWorkoutSheet — swim', () => {
  const swim = training('SWIMMING', [
    { type: 'WARMUP', distanceMeters: 400, intensityTarget: 70, label: '', strokeType: 'CHOICE' },
    {
      type: 'INTERVAL',
      label: '',
      repetitions: 10,
      restDurationSeconds: 15,
      restIntensity: 0,
      elements: [
        {
          type: 'INTERVAL',
          distanceMeters: 100,
          intensityTarget: 100,
          label: '',
          strokeType: 'FREESTYLE',
          sendOffSeconds: 120,
        },
      ],
    },
    { type: 'COOLDOWN', distanceMeters: 200, intensityTarget: 60, label: '', strokeType: 'CHOICE' },
  ]);
  const sheet = buildWorkoutSheet(swim, ctx);

  it('leads with distance and groups the set into one line', () => {
    expect(sheet.heroMode).toBe('DISTANCE');
    expect(sheet.totalMeters).toBe(1600);
    expect(sheet.sections.map((s) => s.kind)).toEqual(['WARMUP', 'MAIN', 'COOLDOWN']);
    const main = sheet.sections[1].lines[0];
    expect(main.reps).toBe(10);
    expect(main.amount).toBe('100');
    expect(main.target).toBe('1:45 /100 m');
    expect(main.total).toBe('1,000 m');
  });

  it('reads the send-off and the rest it leaves', () => {
    const cycle = sheet.sections[1].lines[0].cycle;
    expect(cycle.kind).toBe('SENDOFF');
    expect(cycle.time).toBe('2:00');
    expect(cycle.restSeconds).toBe(15);
    expect(sheet.mainSeconds).toBe(1200);
  });

  it('splits distance by stroke and sizes the chart in metres without rest bars', () => {
    expect(sheet.split.map((s) => [s.key, s.value])).toEqual([
      ['STROKE.FREESTYLE', 1000],
      ['STROKE.CHOICE', 600],
    ]);
    expect(sheet.chart[1].bars).toHaveLength(10);
    expect(sheet.chart[1].weight).toBe(1000);
    expect(sheet.chart[1].label).toBe('10×100');
  });

  it('colours a block without a stroke by its intensity, not grey', () => {
    const plain = buildWorkoutSheet(
      training('SWIMMING', [
        { type: 'INTERVAL', distanceMeters: 200, intensityTarget: 100, label: '' },
      ]),
      ctx,
    );
    expect(plain.sections[0].lines[0].color).not.toBe('#636e72');
  });
});

describe('buildWorkoutSheet — bike', () => {
  const bike = training('CYCLING', [
    {
      type: 'INTERVAL',
      label: 'Sweet spot',
      repetitions: 3,
      restDurationSeconds: 300,
      restIntensity: 55,
      elements: [{ type: 'INTERVAL', durationSeconds: 720, intensityTarget: 90, label: '' }],
    },
    { type: 'RAMP', durationSeconds: 600, intensityStart: 50, intensityEnd: 75, label: '' },
  ]);
  const sheet = buildWorkoutSheet(bike, ctx);

  it('shows watts, rest target and time totals', () => {
    const line = sheet.sections[0].lines[0];
    expect(sheet.heroMode).toBe('DURATION');
    expect(line.target).toBe('225 W');
    expect(line.targetPct).toBe('90%');
    expect(line.cycle).toMatchObject({ kind: 'REST', time: '5:00', restTarget: '138 W' });
    expect(line.total).toBe('46 min');
    expect(sheet.chart[0].bars).toHaveLength(5);
  });

  it('formats a ramp as a range', () => {
    const ramp = sheet.sections[0].lines[1];
    expect(ramp.target).toBe('125 → 188 W');
    expect(ramp.targetPct).toBe('50 → 75%');
  });

  it('draws a warm-up rising and a cool-down falling', () => {
    const ramp = (intensityStart: number, intensityEnd: number): WorkoutBlock => ({
      type: 'RAMP',
      durationSeconds: 600,
      intensityStart,
      intensityEnd,
      label: '',
    });
    const chart = buildWorkoutSheet(training('CYCLING', [ramp(50, 100), ramp(100, 50)]), ctx).chart;
    const paths = chart.flatMap((group) => group.bars.map((bar) => bar.clipPath));
    expect(paths).toEqual([
      'polygon(0 50%, 100% 0%, 100% 100%, 0 100%)',
      'polygon(0 0%, 100% 50%, 100% 100%, 0 100%)',
    ]);
  });
});

describe('splitBrickLegs', () => {
  const leg = (label: string): WorkoutBlock => ({ type: 'STEADY', durationSeconds: 600, label });
  const t = (transitionType?: 'T1' | 'T2'): WorkoutBlock => ({
    type: 'TRANSITION',
    durationSeconds: 120,
    label: '',
    transitionType,
  });

  it('reads a single untyped transition as bike then run', () => {
    expect(splitBrickLegs([leg('a'), t(), leg('b')]).map((s) => s.sport ?? s.transition)).toEqual([
      'CYCLING',
      'T2',
      'RUNNING',
    ]);
  });

  it('reads two transitions as swim, bike, run', () => {
    expect(
      splitBrickLegs([leg('a'), t('T1'), leg('b'), t('T2'), leg('c')]).map(
        (s) => s.sport ?? s.transition,
      ),
    ).toEqual(['SWIMMING', 'T1', 'CYCLING', 'T2', 'RUNNING']);
  });

  it('builds one section per leg with its own units', () => {
    const sheet = buildWorkoutSheet(
      training('BRICK', [
        { type: 'STEADY', durationSeconds: 1200, intensityTarget: 85, label: '' },
        t(),
        { type: 'STEADY', durationSeconds: 1200, intensityTarget: 88, label: '' },
      ]),
      ctx,
    );
    expect(sheet.sections.map((s) => s.kind)).toEqual(['LEG', 'TRANSITION', 'LEG']);
    expect(sheet.sections[0].lines[0].target).toBe('213 W');
    expect(sheet.sections[2].lines[0].target).toBe('4:44 /km');
    expect(sheet.legs.map((l) => l.sport)).toEqual(['CYCLING', 'RUNNING']);
  });
});
