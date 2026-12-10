import { describe, expect, it } from 'vitest';
import { isAuthFailure, sseRetryDelay, SSE_RETRY_MAX_MS } from './sse-reconnect.util';

describe('sseRetryDelay', () => {
  it('doubles from three seconds', () => {
    expect([0, 1, 2, 3].map(sseRetryDelay)).toEqual([3_000, 6_000, 12_000, 24_000]);
  });

  it('caps at one minute', () => {
    expect(sseRetryDelay(5)).toBe(SSE_RETRY_MAX_MS);
    expect(sseRetryDelay(50)).toBe(SSE_RETRY_MAX_MS);
  });
});

describe('isAuthFailure', () => {
  it('only matches 401 and 403', () => {
    expect([401, 403, 500, 502, 404].map(isAuthFailure)).toEqual([true, true, false, false, false]);
  });
});
