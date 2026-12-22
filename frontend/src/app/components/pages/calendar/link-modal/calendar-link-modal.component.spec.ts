import { describe, expect, it } from 'vitest';
import { SavedSession } from '../../../../services/history.service';
import { Candidate, obviousMatch, sortByMatch } from './calendar-link-modal.component';

const run = { id: 's1', sportType: 'RUNNING', date: new Date('2026-12-21T09:00:00') };
const session = run as unknown as SavedSession;

const candidate = (id: string, sport: string, when: string): Candidate => ({
  id,
  sport,
  when,
  title: id,
  hasTime: false,
});

describe('link candidates', () => {
  const ride = candidate('ride', 'CYCLING', '2026-12-21');
  const nearRun = candidate('near', 'RUNNING', '2026-12-22');
  const farRun = candidate('far', 'RUNNING', '2026-12-24');

  it('lists the same sport first, nearest day first', () => {
    const ids = sortByMatch([ride, farRun, nearRun], session).map((c) => c.id);
    expect(ids).toEqual(['near', 'far', 'ride']);
  });

  it('preselects only an unambiguous match', () => {
    const sameDay = candidate('same', 'RUNNING', '2026-12-21');
    expect(obviousMatch([ride], session)).toBe(ride);
    expect(obviousMatch([ride, sameDay, nearRun], session)).toBe(sameDay);
    expect(obviousMatch([ride, nearRun], session)).toBeNull();
  });
});
