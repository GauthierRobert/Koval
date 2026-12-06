import { describe, expect, it } from 'vitest';
import { FpsGovernor, lowerQuality, QUALITY } from './quality';

/** Feeds the governor `seconds` of frames at a steady frame rate; returns its last advice. */
function run(governor: FpsGovernor, fps: number, seconds: number): ('scale' | 'tier' | null)[] {
  const advice: ('scale' | 'tier' | null)[] = [];
  for (let t = 0; t < seconds; t += 1 / fps) {
    const a = governor.sample(1 / fps);
    if (a) advice.push(a);
  }
  return advice;
}

describe('FpsGovernor', () => {
  it('leaves a smooth game alone', () => {
    expect(run(new FpsGovernor(), 60, 30)).toEqual([]);
  });

  it('reacts within seconds even at a handful of frames per second', () => {
    const governor = new FpsGovernor(0.5);
    const advice = run(governor, 4, 6);
    expect(advice[0]).toBe('scale');
    expect(governor.renderScale).toBeLessThan(1);
  });

  it('lowers the resolution down to its floor, then asks for a lower tier', () => {
    const governor = new FpsGovernor(0.6);
    const advice = run(governor, 20, 60);
    expect(advice.filter((a) => a === 'scale').length).toBeGreaterThan(0);
    expect(advice).toContain('tier');
    expect(governor.renderScale).toBeCloseTo(0.6, 5);
  });

  it('restarts at full resolution with a new floor after a rebuild', () => {
    const governor = new FpsGovernor(0.7);
    run(governor, 10, 20);
    governor.reset(0.5);
    expect(governor.renderScale).toBe(1);
  });
});

describe('quality tiers', () => {
  it('step down from high to low and stop there', () => {
    expect(lowerQuality('high')).toBe('medium');
    expect(lowerQuality('medium')).toBe('low');
    expect(lowerQuality('low')).toBeNull();
  });

  it('use cheap shading and no post-processing on the low tier only', () => {
    expect(QUALITY.low.liteShading).toBe(true);
    expect(QUALITY.low.postFx).toBe('none');
    expect(QUALITY.medium.liteShading).toBe(false);
    expect(QUALITY.high.liteShading).toBe(false);
  });
});
