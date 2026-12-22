import { describe, expect, it } from 'vitest';
import { formatTargetTime } from './target-time.pipe';

describe('formatTargetTime', () => {
  it('drops the leading zeros of a clock time', () => {
    expect(formatTargetTime('04:45:00')).toBe('4:45:00');
    expect(formatTargetTime('00:42:30')).toBe('42:30');
    expect(formatTargetTime('0:42:30')).toBe('42:30');
    expect(formatTargetTime('04:45')).toBe('4:45');
    expect(formatTargetTime('10:05:00')).toBe('10:05:00');
  });

  it('leaves anything else as the athlete typed it', () => {
    expect(formatTargetTime(' sub 5h ')).toBe('sub 5h');
    expect(formatTargetTime('4h30')).toBe('4h30');
    expect(formatTargetTime(null)).toBe('');
  });
});
