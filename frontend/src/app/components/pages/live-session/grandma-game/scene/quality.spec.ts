import { describe, expect, it } from 'vitest';
import { classifyDevice, FpsGovernor, lowerQuality, QUALITY } from './quality';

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

describe('classifyDevice', () => {
  const laptop = { cores: 12, memoryGb: 8, mobile: false };

  it('starts a laptop with a dedicated card on high', () => {
    const renderer = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU Direct3D11 vs_5_0 ps_5_0)';
    expect(classifyDevice({ ...laptop, renderer })).toBe('high');
  });

  it('starts Apple silicon and a well-equipped Iris Xe laptop on high', () => {
    expect(classifyDevice({ ...laptop, renderer: 'Apple M2 Pro' })).toBe('high');
    const iris = 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)';
    expect(classifyDevice({ ...laptop, renderer: iris })).toBe('high');
  });

  it('keeps older Intel graphics and small machines lower', () => {
    const uhd = 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)';
    expect(classifyDevice({ ...laptop, renderer: uhd })).toBe('medium');
    expect(classifyDevice({ renderer: uhd, cores: 4, memoryGb: 4, mobile: false })).toBe('low');
  });

  it('puts software rendering and phones on low', () => {
    expect(classifyDevice({ ...laptop, renderer: 'Google SwiftShader' })).toBe('low');
    expect(classifyDevice({ ...laptop, renderer: 'Apple GPU', mobile: true })).toBe('low');
  });

  it('does not judge a browser capped at 30 FPS (battery saver) as too slow', () => {
    expect(run(new FpsGovernor(), 30, 30)).toEqual([]);
  });
});
