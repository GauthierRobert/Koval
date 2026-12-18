import { describe, expect, it } from 'vitest';
import {
  classifyDevice,
  ClimbBack,
  FrameWatch,
  SheetWatch,
  PaceProbe,
  frameRateFor,
  higherQuality,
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
    expect(classifyDevice({ cores: 8, memoryGb: 4, mobile: true })).toBe('medium');
    expect(classifyDevice({ cores: 6, memoryGb: 8, mobile: false })).toBe('high');
  });

  it('gives the best machines the full landscape', () => {
    expect(classifyDevice({ cores: 8, memoryGb: 8, mobile: false })).toBe('ultra');
    expect(classifyDevice({ cores: 8, memoryGb: 8, mobile: true })).toBe('ultra');
    // A computer that does not tell its memory is taken at its cores; a phone is not.
    expect(classifyDevice({ cores: 10, mobile: false })).toBe('ultra');
    expect(classifyDevice({ cores: 8, mobile: true })).toBe('medium');
    expect(QUALITY.ultra.maxPixels).toBe(QUALITY.high.maxPixels);
    expect(QUALITY.ultra.rich && !QUALITY.high.rich).toBe(true);
  });

  it('steps down one tier at a time and never above a remembered ceiling', () => {
    expect(lowerQuality('ultra')).toBe('high');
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

  it('draws 30 frames a second on a phone left on auto', () => {
    expect(frameRateFor('auto', false, true)).toBe(30);
    expect(frameRateFor(60, false, true)).toBe(60);
  });

  it('on a phone, only steps down as frames fall toward the floor', () => {
    const floor = (fps: number) => {
      const watch = new FrameWatch();
      for (let t = 0; t < 30; t += 1 / fps) if (watch.sample(1000 / fps, 30, 0, 15)) return true;
      return false;
    };
    // 22 frames a second for 30 asked: slow without a floor, good enough with one.
    expect(run(new FrameWatch(), 22, 30, 30)).toBe(true);
    expect(floor(22)).toBe(false);
    expect(floor(16)).toBe(true);
  });
});

describe('ClimbBack', () => {
  const low = { quality: 'low' as const, shrink: 1 };

  it('counts how long frames have come on time, and starts again after a late spell', () => {
    const watch = new FrameWatch();
    run(watch, 60, 20);
    expect(watch.onTimeMs).toBeGreaterThan(12_000);
    // 50 frames a second where 60 were asked: not slow enough to step down, but not on time.
    expect(run(watch, 50, 4)).toBe(false);
    expect(watch.onTimeMs).toBe(0);
  });

  it('waits for ten seconds of frames on time, then tries one tier finer', () => {
    const climb = new ClimbBack();
    expect(climb.next(8000, low, 'high')).toBeNull();
    expect(climb.next(10_000, low, 'high')).toEqual({ quality: 'medium', shrink: 1 });
  });

  it('gives a shrunk picture its pixels back before a finer tier', () => {
    const climb = new ClimbBack();
    expect(climb.next(10_000, { quality: 'low', shrink: 0.512 }, 'high')).toEqual({
      quality: 'low',
      shrink: expect.closeTo(0.8, 5),
    });
    expect(climb.next(10_000, { quality: 'low', shrink: 0.64 }, 'high')).toEqual(low);
    expect(climb.next(10_000, { quality: 'low', shrink: 0.8 }, 'high')).toEqual(low);
  });

  it('never goes above the picture the ride started with', () => {
    const climb = new ClimbBack();
    expect(climb.next(60_000, { quality: 'medium', shrink: 1 }, 'medium')).toBeNull();
    expect(climb.next(60_000, low, 'low')).toBeNull();
    expect(higherQuality('low', 'high')).toBe('medium');
    expect(higherQuality('medium', 'high')).toBe('high');
    expect(higherQuality('high', 'high')).toBeNull();
  });

  it('waits twice as long after a try that had to be undone, up to five minutes', () => {
    const climb = new ClimbBack();
    climb.tried(100_000);
    climb.failed(112_000);
    expect(climb.next(19_000, low, 'high')).toBeNull();
    expect(climb.next(20_000, low, 'high')).not.toBeNull();
    for (let i = 0, at = 200_000; i < 8; i++, at += 50_000) {
      climb.tried(at);
      climb.failed(at + 5000);
    }
    expect(climb.next(319_000, low, 'high')).toBeNull();
    expect(climb.next(320_000, low, 'high')).not.toBeNull();
  });

  it('does not hold a step down long after a try against that try', () => {
    const climb = new ClimbBack();
    climb.tried(100_000);
    climb.failed(100_000 + 26_000);
    expect(climb.next(10_000, low, 'high')).not.toBeNull();
    // Nor a step down that follows no try at all.
    climb.failed(200_000);
    expect(climb.next(10_000, low, 'high')).not.toBeNull();
  });

  it('starts afresh when the tier is picked by hand', () => {
    const climb = new ClimbBack();
    climb.tried(0);
    climb.failed(1000);
    climb.reset();
    expect(climb.next(10_000, low, 'high')).not.toBeNull();
  });
});

describe('SheetWatch', () => {
  /** Frames a second apart; `crowdedAt` are the seconds when the sheet was tidied, crowded. */
  const ride = (watch: SheetWatch, from: number, to: number, crowdedAt: number[] = []) => {
    const steps: [number, string][] = [];
    for (let t = from; t < to; t++) {
      const hit = crowdedAt.includes(t);
      const step = watch.step(t * 1000, hit, hit, false);
      if (step) steps.push([t, step]);
    }
    return steps;
  };

  it('goes coarser when the sheet is tidied and still crowded, not when it has room', () => {
    const watch = new SheetWatch();
    expect(watch.step(0, false, false, false)).toBeNull();
    expect(watch.step(1000, true, false, false)).toBeNull();
    expect(watch.step(2000, true, true, false)).toBe('coarser');
  });

  it('gives the detail back once the sheet has been calm for a while', () => {
    expect(ride(new SheetWatch(), 0, 45, [3])).toEqual([
      [3, 'coarser'],
      [23, 'finer'],
      [43, 'finer'],
    ]);
  });

  it('waits twice as long after a try that crowded the sheet again', () => {
    // Given back at 23 s, crowded again at 25 s: the next try comes 40 s later, not 20.
    expect(ride(new SheetWatch(), 0, 70, [3, 25])).toEqual([
      [3, 'coarser'],
      [23, 'finer'],
      [25, 'coarser'],
      [65, 'finer'],
    ]);
  });

  it('does not count a stopped ride as calm', () => {
    const watch = new SheetWatch();
    for (let t = 0; t < 60; t++) expect(watch.step(t * 1000, false, false, true)).toBeNull();
    expect(watch.step(78_000, false, false, false)).toBeNull();
    expect(watch.step(79_000, false, false, false)).toBe('finer');
  });
});
