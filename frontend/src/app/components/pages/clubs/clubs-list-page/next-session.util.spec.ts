import { describe, expect, it } from 'vitest';
import { CalendarClubSession } from '../../../../services/calendar.service';
import { nextSessionByClub } from './next-session.util';

const session = (id: string, clubId: string, scheduledAt: string, cancelled = false) =>
  ({ id, clubId, scheduledAt, cancelled }) as CalendarClubSession;

describe('nextSessionByClub', () => {
  it('keeps the first upcoming session of each club, whatever the order', () => {
    const next = nextSessionByClub(
      [
        session('later', 'a', '2026-05-08T18:00:00'),
        session('soon', 'a', '2026-05-06T18:00:00'),
        session('past', 'a', '2026-05-04T18:00:00'),
        session('cancelled', 'b', '2026-05-06T09:00:00', true),
        session('b1', 'b', '2026-05-07T09:00:00'),
      ],
      new Date('2026-05-05T12:00:00'),
    );
    expect(next.get('a')?.id).toBe('soon');
    expect(next.get('b')?.id).toBe('b1');
  });

  it('has no entry for a club with nothing planned', () => {
    expect(nextSessionByClub([], new Date()).size).toBe(0);
  });
});
