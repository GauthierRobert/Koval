import { formatDuration, formatTimeHMS } from '../components/shared/format/format.utils';

/**
 * An exact length of time on an axis or for a best effort: "5 s", "20 min", "1h 30m" like every
 * duration, and the clock ("1:30") when it is not a whole number of minutes.
 */
export function formatEffortDuration(seconds: number): string {
  const s = Math.round(seconds);
  return s < 60 || s % 60 === 0 ? formatDuration(s) : formatTimeHMS(s);
}
