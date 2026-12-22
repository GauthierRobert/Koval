import { describe, expect, it } from 'vitest';
import { WellnessEntry, WellnessTrend } from '../../../../services/wellness.service';
import { firstImplausible, hasAnswer, todaysEntry, toInput } from './checkin.utils';

const entry: WellnessEntry = {
  id: 'w1',
  date: '2026-12-23',
  sleepHours: 7.5,
  notes: 'late dinner',
};

describe('check-in', () => {
  it('knows whether the athlete already checked in today', () => {
    const trend = { latest: entry } as WellnessTrend;
    expect(todaysEntry(trend, '2026-12-23')).toBe(entry);
    expect(todaysEntry(trend, '2026-12-24')).toBeNull();
    expect(todaysEntry({ latest: null } as WellnessTrend, '2026-12-24')).toBeNull();
  });

  it('needs at least one answer', () => {
    expect(hasAnswer({})).toBe(false);
    expect(hasAnswer({ notes: 'only a note' })).toBe(false);
    expect(hasAnswer({ fatigue: 2 })).toBe(true);
    expect(hasAnswer({ restingHr: 52 })).toBe(true);
  });

  it('finds the first number that cannot be right', () => {
    expect(firstImplausible({ fatigue: 2 })).toBeNull();
    expect(firstImplausible({ sleepHours: 7.5, restingHr: 300 })).toBe('restingHr');
    expect(firstImplausible({ sleepHours: 75, restingHr: 300 })).toBe('sleepHours');
  });

  it('keeps the values the form does not show when it replaces the day', () => {
    expect(toInput(entry)).toMatchObject({ sleepHours: 7.5, notes: 'late dinner' });
    expect(toInput(entry)).not.toHaveProperty('id');
  });
});
