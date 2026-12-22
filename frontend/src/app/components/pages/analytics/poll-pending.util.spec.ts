import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { pollWhileRidesPending } from './poll-pending.util';

describe('pollWhileRidesPending', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('re-fetches while rides are pending, then stops', () => {
    const answers = [2, 1, 0].map((pendingRides) => ({ pendingRides }));
    const fetch = vi.fn(() => of(answers.shift()!));
    const seen: number[] = [];

    pollWhileRidesPending(fetch, 1000).subscribe((r) => seen.push(r.pendingRides));
    vi.advanceTimersByTime(5000);

    expect(seen).toEqual([2, 1, 0]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('gives up after the maximum number of polls', () => {
    const fetch = vi.fn(() => of({ pendingRides: 1 }));

    pollWhileRidesPending(fetch, 1000, 2).subscribe();
    vi.advanceTimersByTime(10_000);

    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('keeps the answer already shown when a re-fetch fails', () => {
    const fetch = vi
      .fn()
      .mockReturnValueOnce(of({ pendingRides: 2 }))
      .mockReturnValue(throwError(() => new Error('down')));
    const seen: number[] = [];
    const failed = vi.fn();

    pollWhileRidesPending(fetch, 1000).subscribe({
      next: (r: { pendingRides: number }) => seen.push(r.pendingRides),
      error: failed,
    });
    vi.advanceTimersByTime(5000);

    expect(seen).toEqual([2]);
    expect(failed).not.toHaveBeenCalled();
  });
});
