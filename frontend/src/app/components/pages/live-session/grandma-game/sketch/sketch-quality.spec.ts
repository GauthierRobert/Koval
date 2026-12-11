import { describe, expect, it } from 'vitest';
import {
  classifyDevice,
  FrameWatch,
  frameRateFor,
  lowerQuality,
  lowestOf,
  pixelRatioFor,
  QUALITY,
} from './sketch-quality';

/** Feeds `seconds` of frames at a steady rate; true if the watch asked to step down. */
function run(watch: FrameWatch, fps: number, seconds: number, target = 60): boolean {
  for (let t = 0; t < seconds; t += 1 / fps) if (watch.sample(1000 / fps, target)) return true;
  return false;
}

describe('FrameWatch', () => {
  it('leaves a smooth picture alone', () => {
    expect(run(new FrameWatch(), 60, 60)).toBe(false);
  });

  it('finds a slow machine out within ten seconds, even at five frames a second', () => {
    expect(run(new FrameWatch(), 5, 10)).toBe(true);
    expect(run(new FrameWatch(), 30, 10)).toBe(true);
  });

  it('accepts 30 frames a second when 30 is what was asked for', () => {
    expect(run(new FrameWatch(), 30, 60, 30)).toBe(false);
  });

  it('forgives a hiccup and ignores gaps', () => {
    const watch = new FrameWatch();
    expect(run(watch, 60, 5)).toBe(false);
    expect(run(watch, 20, 2.5)).toBe(false);
    expect(run(watch, 60, 10)).toBe(false);
    expect(watch.sample(5000, 60)).toBe(false);
  });
});

describe('FrameWatch on a machine far behind', () => {
  it('asks sooner and says so', () => {
    const slow = new FrameWatch();
    expect(run(slow, 40, 7)).toBe(false);
    const old = new FrameWatch();
    expect(run(old, 10, 7)).toBe(true);
    expect(old.farBehind).toBe(true);
    const mild = new FrameWatch();
    expect(run(mild, 40, 12)).toBe(true);
    expect(mild.farBehind).toBe(false);
  });
});

describe('quality tiers', () => {
  it('caps the pixels drawn on a big screen', () => {
    const ratio = pixelRatioFor(QUALITY.low, 2560, 1440, 2);
    expect(2560 * 1440 * ratio * ratio).toBeLessThanOrEqual(QUALITY.low.maxPixels * 1.01);
    expect(pixelRatioFor(QUALITY.high, 1280, 720, 1)).toBe(1);
  });

  it('starts old and small machines lower', () => {
    expect(classifyDevice({ cores: 2, mobile: false })).toBe('low');
    expect(classifyDevice({ cores: 8, memoryGb: 2, mobile: false })).toBe('low');
    expect(classifyDevice({ cores: 8, memoryGb: 8, mobile: true })).toBe('medium');
    expect(classifyDevice({ cores: 8, memoryGb: 8, mobile: false })).toBe('high');
  });

  it('steps down one tier at a time and never above a remembered ceiling', () => {
    expect(lowerQuality('high')).toBe('medium');
    expect(lowerQuality('low')).toBeNull();
    expect(lowestOf('high', 'low')).toBe('low');
    expect(lowestOf('medium', 'high')).toBe('medium');
    expect(lowestOf('medium')).toBe('medium');
  });

  it('halves the frame rate on battery only when left on auto', () => {
    expect(frameRateFor('auto', true)).toBe(30);
    expect(frameRateFor('auto', false)).toBe(60);
    expect(frameRateFor(60, true)).toBe(60);
  });
});
