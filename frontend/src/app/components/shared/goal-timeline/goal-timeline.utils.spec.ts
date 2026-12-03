import { describe, expect, it } from 'vitest';
import { thinTicks } from './goal-timeline.utils';

describe('thinTicks', () => {
  const ticks = [0, 8, 16, 24, 32, 40].map((x) => ({ label: `t${x}`, x }));

  it('keeps every tick when they are far enough apart', () => {
    expect(thinTicks(ticks, 8)).toHaveLength(6);
  });

  it('drops ticks closer than the minimum gap to the previous kept tick', () => {
    expect(thinTicks(ticks, 15).map((t) => t.x)).toEqual([0, 16, 32]);
  });

  it('handles an empty list', () => {
    expect(thinTicks([], 10)).toEqual([]);
  });
});
