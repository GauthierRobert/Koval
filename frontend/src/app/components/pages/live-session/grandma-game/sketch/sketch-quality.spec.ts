import { describe, expect, it } from 'vitest';
import {
  classifyDevice,
  FrameWatch,
  PaceProbe,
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

describe('FrameWatch on a screen with a pace of its own', () => {
  it('accepts the pace of a 30 Hz screen once it is known', () => {
    expect(run(new FrameWatch(), 30, 30)).toBe(true);
    const watch = new FrameWatch();
    for (let t = 0; t < 30; t += 1 / 30) expect(watch.sample(1000 / 30, 60, 33.3)).toBe(false);
  });

  it('still finds a machine slower than that pace', () => {
    const watch = new FrameWatch();
    let asked = false;
    for (let t = 0; t < 12; t += 1 / 12) asked ||= watch.sample(1000 / 12, 60, 33.3);
    expect(asked).toBe(true);
    expect(watch.mean).toBeCloseTo(1000 / 12, 0);
  });
});

describe('PaceProbe', () => {
  const high = { quality: 'high', shrink: 1 } as const;
  const medium = { quality: 'medium', shrink: 1 } as const;
  const low = { quality: 'low', shrink: 1 } as const;

  it('keeps stepping down while coarser pictures come sooner', () => {
    const probe = new PaceProbe();
    expect(probe.judge(40, high)).toBeNull();
    expect(probe.judge(30, medium)).toBeNull();
    expect(probe.judge(24, low)).toBeNull();
    expect(probe.judge(21, { quality: 'low', shrink: 0.85 })).toBeNull();
  });

  it('goes back to the first picture when two coarser ones were no faster', () => {
    const probe = new PaceProbe();
    expect(probe.judge(33.3, high)).toBeNull();
    expect(probe.judge(33.4, medium)).toBeNull();
    expect(probe.judge(33.2, low)).toEqual(high);
    // Learnt: the next slow spell starts a new count.
    expect(probe.judge(50, high)).toBeNull();
  });

  it('counts from the last step that helped', () => {
    const probe = new PaceProbe();
    expect(probe.judge(60, high)).toBeNull();
    expect(probe.judge(34, medium)).toBeNull();
    expect(probe.judge(33.5, low)).toBeNull();
    expect(probe.judge(33.4, { quality: 'low', shrink: 0.85 })).toEqual(medium);
  });

  it('forgets what it saw when the tier is picked by hand', () => {
    const probe = new PaceProbe();
    probe.judge(33, high);
    probe.judge(33, medium);
    probe.reset();
    expect(probe.judge(33, low)).toBeNull();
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
