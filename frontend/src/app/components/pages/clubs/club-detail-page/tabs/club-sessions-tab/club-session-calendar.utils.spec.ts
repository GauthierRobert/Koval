import { describe, expect, it } from 'vitest';
import { nextDateFor } from './club-session-calendar.utils';

describe('nextDateFor', () => {
  const wednesdayNoon = new Date(2026, 6, 15, 12, 0);

  it('finds the next occurrence of the weekday', () => {
    expect(nextDateFor('FRIDAY', '18:30', wednesdayNoon)).toEqual(new Date(2026, 6, 17, 18, 30));
    expect(nextDateFor('MONDAY', '07:00', wednesdayNoon)).toEqual(new Date(2026, 6, 20, 7, 0));
  });

  it('counts today only while the start time is ahead', () => {
    expect(nextDateFor('WEDNESDAY', '18:00', wednesdayNoon)?.getDate()).toBe(15);
    expect(nextDateFor('WEDNESDAY', '09:00', wednesdayNoon)?.getDate()).toBe(22);
  });

  it('has no answer without a weekday', () => {
    expect(nextDateFor('', '09:00', wednesdayNoon)).toBeNull();
  });
});
