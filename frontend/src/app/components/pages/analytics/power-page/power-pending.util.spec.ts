import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { PowerRecordsResult } from '../../../../services/analytics.service';
import { pollWhilePending } from './power-pending.util';

const result = (pendingSessions: number, watts: number): PowerRecordsResult => ({
  pendingSessions,
  records: [{ durationSeconds: 5, watts, sessionId: 's' }],
});

describe('pollWhilePending', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('re-fetches while rides are pending, then stops', () => {
    const answers = [result(2, 800), result(1, 850), result(0, 900)];
    const fetch = vi.fn(() => of(answers.shift()!));
    const seen: number[] = [];

    pollWhilePending(fetch, 1000).subscribe((r) => seen.push(r.records[0].watts));
    expect(seen).toEqual([800]);

    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([800, 850]);
    vi.advanceTimersByTime(1000);
    expect(seen).toEqual([800, 850, 900]);
    vi.advanceTimersByTime(5000);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('does not poll when nothing is pending', () => {
    const fetch = vi.fn(() => of(result(0, 700)));
    pollWhilePending(fetch, 1000).subscribe();
    vi.advanceTimersByTime(10_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('gives up after the poll limit', () => {
    const fetch = vi.fn(() => of(result(3, 700)));
    pollWhilePending(fetch, 1000, 2).subscribe();
    vi.advanceTimersByTime(10_000);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
