import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { every, MAX_FRAME_GAP_S, RideLoop } from './ride-loop';

describe('RideLoop', () => {
  let now = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Lets the pending step run after `ms` on the clock. */
  const after = (ms: number) => {
    now += ms;
    vi.runOnlyPendingTimers();
  };

  it('rides the real time between two steps, however rarely the browser wakes the tab', () => {
    const steps: number[] = [];
    const loop = new RideLoop(
      () => 20,
      (elapsed) => steps.push(elapsed),
    );
    loop.start();
    after(50);
    // A background tab: one wake-up a second, then one a minute.
    after(1000);
    after(60_000);
    loop.stop();
    expect(steps).toEqual([0.05, 1, 60]);
  });

  it('does not ride through a night of sleep', () => {
    const steps: number[] = [];
    const loop = new RideLoop(
      () => 20,
      (elapsed) => steps.push(elapsed),
    );
    loop.start();
    after(8 * 3600_000);
    loop.stop();
    expect(steps).toEqual([MAX_FRAME_GAP_S]);
  });

  it('keeps going after a step that throws, and stops when told', () => {
    let calls = 0;
    const loop = new RideLoop(
      () => 20,
      () => {
        calls++;
        throw new Error('boom');
      },
    );
    loop.start();
    expect(() => after(50)).toThrow('boom');
    expect(() => after(50)).toThrow('boom');
    loop.stop();
    after(50);
    expect(calls).toBe(2);
  });
});

describe('every', () => {
  it('is due once per interval of the time fed to it', () => {
    const due = every(5);
    const hits = [2, 2, 2, 2, 2, 200].map((s) => due(s));
    expect(hits).toEqual([false, false, true, false, false, true]);
  });
});
