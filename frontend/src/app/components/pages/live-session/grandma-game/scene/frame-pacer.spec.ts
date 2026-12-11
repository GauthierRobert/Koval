import { describe, expect, it } from 'vitest';
import { FramePacer } from './frame-pacer';

/** Frames drawn per second on a screen of `hz`, measured once the pacer knows the screen. */
function drawnFps(hz: number, maxFps: number): number {
  const pacer = new FramePacer();
  const interval = 1000 / hz;
  let drawn = 0;
  const warmup = hz * 2;
  const measured = hz * 10;
  for (let i = 0; i < warmup + measured; i++) {
    const due = pacer.due(i * interval, maxFps);
    if (due && i >= warmup) drawn++;
  }
  return drawn / 10;
}

describe('FramePacer', () => {
  it('draws every refresh of a 60 Hz screen', () => {
    expect(drawnFps(60, 60)).toBeCloseTo(60, 0);
  });

  it('halves the work on 120 and 144 Hz screens', () => {
    expect(drawnFps(120, 60)).toBeCloseTo(60, 0);
    expect(drawnFps(144, 60)).toBeCloseTo(72, 0);
  });

  it('never lands under the frame rate the quality governor accepts', () => {
    for (const hz of [60, 75, 90, 120, 144, 165, 240])
      expect(drawnFps(hz, 30)).toBeGreaterThanOrEqual(28);
  });

  it('keeps ticking slowly for a hidden view', () => {
    expect(drawnFps(60, 10)).toBeCloseTo(10, 0);
  });
});
