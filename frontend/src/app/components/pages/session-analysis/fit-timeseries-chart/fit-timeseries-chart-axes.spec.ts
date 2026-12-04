import { describe, expect, it } from 'vitest';
import { niceCeil, niceStep, niceTicks } from './fit-timeseries-chart-axes';

describe('chart axes', () => {
  it('picks 1/2/2.5/5 × 10ⁿ steps', () => {
    expect(niceStep(400, 4)).toBe(100);
    expect(niceStep(90, 4)).toBe(25);
    expect(niceStep(75, 3)).toBe(25);
    expect(niceStep(7, 4)).toBe(2);
  });

  it('lists round ticks inside the range', () => {
    expect(niceTicks(0, 400)).toEqual([0, 100, 200, 300, 400]);
    expect(niceTicks(90, 190, 4)).toEqual([100, 125, 150, 175]);
  });

  it('rounds a scale top up to the next step', () => {
    expect(niceCeil(342)).toBe(400);
    expect(niceCeil(260)).toBe(300);
    expect(niceCeil(0)).toBe(1);
  });
});
