import { describe, expect, it } from 'vitest';
import { WorkoutBlock } from '../../../../models/training.model';
import {
  duplicateAt,
  insertAfter,
  makeRepeat,
  purposeOf,
  removeAt,
  repeatAt,
  ungroupAt,
  withAmount,
  withPurpose,
  withReps,
  withShape,
} from './builder-blocks';

const steady = (pct = 75, label = 'Steady'): WorkoutBlock => ({
  type: 'STEADY',
  label,
  durationSeconds: 600,
  intensityTarget: pct,
});

describe('purposeOf', () => {
  it('reads constant blocks from their type', () => {
    expect(purposeOf({ type: 'INTERVAL', label: 'x' })).toBe('WORK');
    expect(purposeOf({ type: 'PAUSE', label: 'Recovery' })).toBe('REST');
    expect(purposeOf({ type: 'WARMUP', label: 'x' })).toBe('WARMUP');
  });

  it('reads steady and ramp blocks from their label', () => {
    expect(purposeOf(steady(50, 'Recovery'))).toBe('RECOVERY');
    expect(
      purposeOf({ type: 'RAMP', label: 'Warm-up', intensityStart: 50, intensityEnd: 75 }),
    ).toBe('WARMUP');
    expect(purposeOf({ type: 'RAMP', label: 'Ramp 60→90%' })).toBe('STEADY');
  });
});

describe('withPurpose / withShape', () => {
  it('maps recovery onto a steady block and renames an automatic label', () => {
    const b = withPurpose(steady(), 'RECOVERY');
    expect(b.type).toBe('STEADY');
    expect(b.label).toBe('Recovery');
    expect(purposeOf(b)).toBe('RECOVERY');
  });

  it('keeps a custom name', () => {
    expect(withPurpose(steady(75, 'Big gear'), 'WORK').label).toBe('Big gear');
  });

  it('drops intensity for rest', () => {
    const b = withPurpose(steady(), 'REST');
    expect(b.type).toBe('PAUSE');
    expect(b.intensityTarget).toBeUndefined();
  });

  it('turns a warm-up into a ramp and back without losing its purpose', () => {
    const warm: WorkoutBlock = {
      type: 'WARMUP',
      label: 'Warm-up',
      durationSeconds: 600,
      intensityTarget: 55,
    };
    const ramp = withShape(warm, true);
    expect(ramp).toMatchObject({ type: 'RAMP', intensityStart: 55, intensityEnd: 75 });
    expect(purposeOf(ramp)).toBe('WARMUP');
    const back = withShape(ramp, false);
    expect(back).toMatchObject({ type: 'WARMUP', intensityTarget: 75 });
    expect(back.intensityStart).toBeUndefined();
  });
});

describe('withAmount', () => {
  it('keeps time and distance exclusive', () => {
    const byDistance = withAmount(steady(), { meters: 400 });
    expect(byDistance.durationSeconds).toBeUndefined();
    expect(byDistance.distanceMeters).toBe(400);
    expect(withAmount(byDistance, { seconds: 90 })).toMatchObject({
      durationSeconds: 90,
      distanceMeters: undefined,
    });
  });
});

describe('tree operations', () => {
  const blocks = [steady(60), makeRepeat(3, [steady(100), steady(50)]), steady(50)];

  it('removes a step and drops a repeat left empty', () => {
    const one = removeAt(blocks, { index: 1, child: 0 });
    expect(one[1].elements).toHaveLength(1);
    const none = removeAt(one, { index: 1, child: 0 });
    expect(none).toHaveLength(2);
  });

  it('duplicates a step inside its repeat', () => {
    const r = duplicateAt(blocks, { index: 1, child: 1 });
    expect(r.blocks[1].elements).toHaveLength(3);
    expect(r.path).toEqual({ index: 1, child: 2 });
  });

  it('wraps a block into a repeat of two rounds', () => {
    const next = repeatAt(blocks, 0);
    expect(next[0].repetitions).toBe(2);
    expect(next[0].elements).toEqual([blocks[0]]);
  });

  it('clamps rounds and keeps the automatic label in step', () => {
    expect(withReps(blocks[1], 0)).toMatchObject({ repetitions: 1, label: '1x Set' });
    expect(withReps({ ...blocks[1], label: 'Main set' }, 5).label).toBe('Main set');
  });

  it('ungroups every round, with rest between rounds', () => {
    const withRest = [{ ...blocks[1], restDurationSeconds: 60, restIntensity: 0 }];
    const flat = ungroupAt(withRest, 0);
    expect(flat).toHaveLength(3 * 2 + 2);
    expect(flat[2]).toMatchObject({ type: 'PAUSE', durationSeconds: 60 });
  });

  it('inserts after the selected block, or at the end', () => {
    expect(insertAfter(blocks, { index: 0, child: -1 }, [steady(90)]).index).toBe(1);
    expect(insertAfter(blocks, null, [steady(90)]).index).toBe(3);
  });
});
