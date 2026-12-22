import { describe, expect, it } from 'vitest';
import { formatEffortDuration } from './effort-duration.util';

describe('formatEffortDuration', () => {
  it.each([
    [0, '0 min'],
    [5, '5 s'],
    [60, '1 min'],
    [90, '1:30'],
    [1200, '20 min'],
    [3600, '1h'],
    [5400, '1h 30m'],
    [3690, '1:01:30'],
  ])('writes %i s as %s', (seconds, text) => {
    expect(formatEffortDuration(seconds)).toBe(text);
  });
});
