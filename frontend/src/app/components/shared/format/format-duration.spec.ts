import { describe, expect, it } from 'vitest';
import { formatDuration } from './format.utils';

describe('formatDuration', () => {
  it.each([
    [0, '0 min'],
    [40, '40 s'],
    [45 * 60, '45 min'],
    [3600, '1h'],
    [3900, '1h 05m'],
    [2 * 3600 + 29 * 60 + 31, '2h 29m'],
    [3599, '59 min'],
    [null, '\u2014'],
    [undefined, '\u2014'],
    [NaN, '\u2014'],
  ])('%s s reads %s', (seconds, text) => expect(formatDuration(seconds)).toBe(text));
});
