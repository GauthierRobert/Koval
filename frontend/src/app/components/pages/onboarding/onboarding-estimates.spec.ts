import { describe, expect, it } from 'vitest';
import {
  cssFromTimeTrials,
  ftpFromTwentyMinutes,
  parseDuration,
  thresholdPaceFromRace,
} from './onboarding-estimates';
import { isInRange, THRESHOLD_SPECS } from './onboarding.model';

describe('onboarding estimates', () => {
  it('takes 95 % of a 20 min test as FTP', () => {
    expect(ftpFromTwentyMinutes(250)).toBe(238);
    expect(ftpFromTwentyMinutes(null)).toBeNull();
    expect(ftpFromTwentyMinutes(20)).toBeNull();
  });

  it('derives the one-hour pace from a race with Riegel', () => {
    // 10 km in 45:00 (4:30 /km) -> a little slower than 10 km pace
    expect(thresholdPaceFromRace(10, 2700)).toBe(274);
    // A 5 km in 20:00 (4:00 /km) gives a slower threshold than 4:00
    const fromFive = thresholdPaceFromRace(5, 1200)!;
    expect(fromFive).toBeGreaterThan(240);
    expect(fromFive).toBeLessThan(260);
    expect(thresholdPaceFromRace(10, null)).toBeNull();
    expect(thresholdPaceFromRace(10, 300)).toBeNull(); // 0:30 /km is not a run
  });

  it('computes CSS from 400 m and 200 m trials', () => {
    expect(cssFromTimeTrials(360, 170)).toBe(95);
    expect(cssFromTimeTrials(170, 360)).toBeNull();
    expect(cssFromTimeTrials(null, 170)).toBeNull();
  });

  it('parses m:ss and h:mm:ss durations', () => {
    expect(parseDuration('45:00')).toBe(2700);
    expect(parseDuration('1:35:20')).toBe(5720);
    expect(parseDuration("6'05")).toBe(365);
    expect(parseDuration('45,30')).toBe(2730);
    expect(parseDuration('6:75')).toBeNull();
    expect(parseDuration('abc')).toBeNull();
    expect(parseDuration('')).toBeNull();
  });

  it('keeps every preset inside its own range', () => {
    for (const spec of Object.values(THRESHOLD_SPECS)) {
      for (const value of Object.values(spec.presets)) expect(isInRange(spec, value)).toBe(true);
    }
    expect(isInRange(THRESHOLD_SPECS.ftp, 40)).toBe(false);
    expect(isInRange(THRESHOLD_SPECS.ftp, null)).toBe(false);
  });
});
