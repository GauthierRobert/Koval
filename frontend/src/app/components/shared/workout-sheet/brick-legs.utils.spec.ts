import { describe, expect, it } from 'vitest';
import { WorkoutBlock } from '../../../models/training.model';
import { legSportAt, splitBrickLegs } from './brick-legs.utils';

const steady = (durationSeconds = 600): WorkoutBlock => ({
  type: 'STEADY',
  label: 'STEADY',
  durationSeconds,
});
const transition = (transitionType?: 'T1' | 'T2'): WorkoutBlock => ({
  type: 'TRANSITION',
  label: 'Transition',
  durationSeconds: 120,
  ...(transitionType ? { transitionType } : {}),
});

describe('brick legs', () => {
  it('reads a single untyped transition as bike then run', () => {
    const legs = splitBrickLegs([steady(), transition(), steady()]);
    expect(legs.map((l) => l.sport)).toEqual(['CYCLING', null, 'RUNNING']);
  });

  it('reads two transitions as swim, bike, run', () => {
    const legs = splitBrickLegs([steady(), transition(), steady(), transition(), steady()]);
    expect(legs.filter((l) => l.sport).map((l) => l.sport)).toEqual([
      'SWIMMING',
      'CYCLING',
      'RUNNING',
    ]);
  });

  it('finds the leg of a block by its index', () => {
    const blocks = [steady(), steady(), transition('T2'), steady()];
    expect(legSportAt(blocks, 1)).toBe('CYCLING');
    expect(legSportAt(blocks, 2)).toBeNull();
    expect(legSportAt(blocks, 3)).toBe('RUNNING');
  });

  it('puts a block about to be appended after a transition in the next leg', () => {
    expect(legSportAt([steady(), transition('T2')], -1)).toBe('RUNNING');
    expect(legSportAt([steady(), transition('T1')], -1)).toBe('CYCLING');
    expect(legSportAt([steady()], -1)).toBe('CYCLING');
    expect(legSportAt([], -1)).toBeNull();
  });
});
