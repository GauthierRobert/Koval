/** First wait before reopening a dropped SSE stream. */
export const SSE_RETRY_BASE_MS = 3_000;
/** Longest wait between attempts while the backend stays unreachable. */
export const SSE_RETRY_MAX_MS = 60_000;

/**
 * Wait before reconnect attempt `attempt` (0-based): 3 s, 6 s, 12 s… capped at one minute, so a
 * backend outage or an offline phone doesn't keep a request going every few seconds.
 */
export function sseRetryDelay(attempt: number): number {
  return Math.min(SSE_RETRY_MAX_MS, SSE_RETRY_BASE_MS * 2 ** Math.max(0, attempt));
}

/** 401/403: the token expired or was revoked. Retrying with it would never succeed. */
export function isAuthFailure(status: number): boolean {
  return status === 401 || status === 403;
}
