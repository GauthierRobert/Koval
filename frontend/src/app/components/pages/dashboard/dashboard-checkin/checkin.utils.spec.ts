import { describe, expect, it } from 'vitest';
import { WellnessEntry, WellnessTrend } from '../../../../services/wellness.service';
import { canSaveCheckin, todaysEntry, toInput } from './checkin.utils';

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

  it('needs at least one value, all of them plausible', () => {
    expect(canSaveCheckin({})).toBe(false);
    expect(canSaveCheckin({ notes: 'only a note' })).toBe(false);
    expect(canSaveCheckin({ fatigue: 2 })).toBe(true);
    expect(canSaveCheckin({ fatigue: 2, restingHr: 300 })).toBe(false);
  });

  it('keeps the values the form does not show when it replaces the day', () => {
    expect(toInput(entry)).toMatchObject({ sleepHours: 7.5, notes: 'late dinner' });
    expect(toInput(entry)).not.toHaveProperty('id');
  });
});
