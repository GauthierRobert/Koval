import { describe, expect, it } from 'vitest';
import { displayStatus, scheduledDayLabel } from './workout-detail.utils';

const today = new Date('2026-12-23T07:00:00');

describe('displayStatus', () => {
  it('shows a planned workout as missed once its day is over', () => {
    expect(displayStatus({ status: 'PENDING', scheduledDate: '2026-12-22' }, today)).toBe('MISSED');
    expect(displayStatus({ status: 'PENDING', scheduledDate: '2026-12-23' }, today)).toBe(
      'PENDING',
    );
  });

  it('keeps the status of a finished or skipped workout', () => {
    expect(displayStatus({ status: 'COMPLETED', scheduledDate: '2026-12-22' }, today)).toBe(
      'COMPLETED',
    );
    expect(displayStatus({ status: 'SKIPPED', scheduledDate: '2026-12-22' }, today)).toBe(
      'SKIPPED',
    );
  });
});

describe('scheduledDayLabel', () => {
  it('names the day when it is close', () => {
    expect(scheduledDayLabel('2026-12-23', 'en-US', today)).toBe('Today · Wednesday, Dec 23');
    expect(scheduledDayLabel('2026-12-24', 'en-US', today)).toBe('Tomorrow · Thursday, Dec 24');
    expect(scheduledDayLabel('2026-12-22', 'fr-FR', today)).toMatch(/^Hier · mardi 22/);
  });

  it('shows only the date further away', () => {
    expect(scheduledDayLabel('2026-12-28', 'en-US', today)).toBe('Monday, Dec 28');
  });
});
