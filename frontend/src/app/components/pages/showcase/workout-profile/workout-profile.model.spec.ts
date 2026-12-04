import { describe, expect, it } from 'vitest';
import {
  DEMO_SESSION,
  formatClock,
  intensityFactor,
  mainSetSpan,
  timeTicks,
  toBars,
  trainingStressScore,
  zoneOf,
} from './workout-profile.model';

describe('workout-profile model', () => {
  it('gives one hour at FTP an IF of 1 and 100 TSS', () => {
    const hourAtFtp = [{ seconds: 3600, start: 100 }];
    expect(intensityFactor(hourAtFtp)).toBeCloseTo(1, 5);
    expect(trainingStressScore(hourAtFtp)).toBeCloseTo(100, 5);
  });

  it('computes the demo session metrics from its blocks', () => {
    expect(formatClock(DEMO_SESSION.reduce((s, b) => s + b.seconds, 0))).toBe('1:23:00');
    expect(intensityFactor(DEMO_SESSION)).toBeCloseTo(0.82, 2);
    expect(Math.round(trainingStressScore(DEMO_SESSION))).toBe(94);
  });

  it('maps % of FTP to zones', () => {
    expect([50, 70, 88, 105, 110].map(zoneOf)).toEqual([1, 2, 3, 4, 5]);
  });

  it('clips ramps and leaves steady blocks unclipped', () => {
    const [ramp, steady] = toBars([
      { seconds: 600, start: 50, end: 100 },
      { seconds: 300, start: 80 },
    ]);
    expect(ramp.clipPath).toBe('polygon(0 50%, 100% 0%, 100% 100%, 0 100%)');
    expect(steady.clipPath).toBeNull();
  });

  it('brackets the main set from its first block to its last effort', () => {
    const span = mainSetSpan(DEMO_SESSION);
    expect(span.leftPct).toBeCloseTo((900 / 4980) * 100, 5);
    expect(span.widthPct).toBeCloseTo((2640 / 4980) * 100, 5);
  });

  it('labels ticks as h:mm', () => {
    expect(timeTicks(DEMO_SESSION, 900).map((t) => t.label)).toEqual([
      '0:00',
      '0:15',
      '0:30',
      '0:45',
      '1:00',
      '1:15',
    ]);
  });
});
