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
    after(50);
    loop.stop();
    // Like the recorder, which records nothing of it and pauses the ride.
    expect(steps).toEqual([0, 0.05]);
  });

  it('catches up a gap the recorder catches up too', () => {
    const steps: number[] = [];
    const loop = new RideLoop(
      () => 20,
      (elapsed) => steps.push(elapsed),
    );
    loop.start();
    after(MAX_FRAME_GAP_S * 1000);
    loop.stop();
    expect(steps).toEqual([MAX_FRAME_GAP_S]);
  });

  it('steps at once when asked, outside the zone, and keeps its beat from there', () => {
    const steps: number[] = [];
    const loop = new RideLoop(
      () => 10,
      (elapsed) => steps.push(elapsed),
    );
    const zone = { runOutsideAngular: vi.fn((fn: () => void) => fn()) };
    // Not started: nothing to step.
    loop.now(zone);
    expect(steps).toEqual([]);
    loop.start();
    now += 30;
    loop.now(zone);
    expect(zone.runOutsideAngular).toHaveBeenCalledTimes(1);
    expect(steps).toEqual([0.03]);
    // The beat it was waiting for is gone: the next one comes a full interval later.
    after(100);
    expect(steps).toHaveLength(2);
    expect(steps[1]).toBeCloseTo(0.1);
    loop.stop();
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
