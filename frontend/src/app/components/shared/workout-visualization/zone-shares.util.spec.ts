import { describe, expect, it } from 'vitest';
import { WorkoutBlock } from '../../../models/training.model';
import { blockColor, intensityToColor } from '../../../services/zone-classification.service';
import { withRamps } from '../block-helpers/block-helpers';
import { zoneShares } from './zone-shares.util';

describe('zoneShares', () => {
  it('adds up the time per zone and colours it like its blocks', () => {
    const shares = zoneShares(
      [
        { zone: 'Z5', percent: 115, seconds: 180 },
        { zone: 'Z1', percent: 50, seconds: 60 },
        { zone: 'Z5', percent: 115, seconds: 60 },
      ],
      'CYCLING',
    );
    expect(shares.map((s) => [s.label, s.seconds, s.percentage])).toEqual([
      ['Z1', 60, 20],
      ['Z5', 240, 80],
    ]);
    expect(shares[1].color).toBe(blockColor({ type: 'INTERVAL', label: '', intensityTarget: 115 }));
  });

  it('is empty without any time', () => {
    expect(zoneShares([], 'RUNNING')).toEqual([]);
  });
});

describe('withRamps', () => {
  const warmup: WorkoutBlock = {
    type: 'WARMUP',
    label: '',
    durationSeconds: 600,
    intensityStart: 50,
    intensityEnd: 75,
  };

  it('draws a block with only a start and an end as a ramp, also inside a repeat', () => {
    const [ramp, set] = withRamps([
      warmup,
      { type: 'INTERVAL', label: '', repetitions: 2, elements: [warmup] },
    ]);
    expect(ramp).toMatchObject({ type: 'RAMP', label: 'Warm-up' });
    expect(blockColor(ramp)).toBe(intensityToColor(62.5));
    expect(set.elements?.[0].type).toBe('RAMP');
  });

  it('leaves other blocks, and the array itself, as they are', () => {
    const blocks: WorkoutBlock[] = [
      { ...warmup, intensityTarget: 60 },
      { type: 'FREE', label: '', durationSeconds: 60 },
    ];
    expect(withRamps(blocks)).toBe(blocks);
    expect(withRamps(null)).toEqual([]);
  });
});
