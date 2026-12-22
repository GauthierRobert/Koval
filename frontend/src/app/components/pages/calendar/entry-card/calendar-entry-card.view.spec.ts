import { describe, expect, it } from 'vitest';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { SavedSession } from '../../../../services/history.service';
import { CalendarClubSession } from '../../../../services/calendar.service';
import { toLocalDateTimeString } from '../../../../utils/date.utils';
import { CalendarEntry } from '../calendar.utils';
import { buildCardView } from './calendar-entry-card.view';

const scheduled = (over: Partial<ScheduledWorkout> = {}) =>
  ({
    id: 'sw1',
    status: 'COMPLETED',
    sportType: 'CYCLING',
    trainingTitle: 'Endurance',
    scheduledDate: '2026-12-01',
    totalDurationSeconds: 3600,
    tss: 60,
    ...over,
  }) as ScheduledWorkout;

const session = (over: Partial<SavedSession> = {}) =>
  ({
    id: 's1',
    title: 'Ride',
    sportType: 'CYCLING',
    totalDuration: 3240,
    tss: 66,
    ...over,
  }) as SavedSession;

describe('buildCardView', () => {
  it('shows how much of the planned duration a completed workout covered', () => {
    const entry: CalendarEntry = { kind: 'fused', scheduled: scheduled(), session: session() };
    const view = buildCardView(entry, true);
    expect(view.state).toBe('done');
    expect(view.compliance).toBe(90);
    expect(view.planned).toEqual({ duration: '1h', tss: 60 });
  });

  it('falls back to TSS when the plan has no duration', () => {
    const entry: CalendarEntry = {
      kind: 'fused',
      scheduled: scheduled({ totalDurationSeconds: undefined, duration: undefined }),
      session: session(),
    };
    expect(buildCardView(entry, true).compliance).toBe(110);
  });

  it('compares the moving time, pauses left out, with the plan', () => {
    const entry: CalendarEntry = {
      kind: 'fused',
      scheduled: scheduled(),
      session: session({ totalDuration: 4000, movingTime: 3600 }),
    };
    const view = buildCardView(entry, true);
    expect(view.duration).toBe('1h');
    expect(view.compliance).toBe(100);
  });

  it('offers to plan a skipped workout again, and only a skipped one', () => {
    const offered = (status: ScheduledWorkout['status']) =>
      buildCardView({ kind: 'scheduled', scheduled: scheduled({ status }) }, true)
        .menu.map((item) => item.id)
        .includes('unskip');
    expect(offered('SKIPPED')).toBe(true);
    expect(offered('PENDING')).toBe(false);
    expect(offered('COMPLETED')).toBe(false);
  });

  it('offers to join a club session only until it starts', () => {
    const at = (offsetMs: number): CalendarEntry => ({
      kind: 'club-session',
      clubSession: {
        id: 'c1',
        title: 'Track',
        scheduledAt: toLocalDateTimeString(new Date(Date.now() + offsetMs)),
        participantIds: [],
      } as unknown as CalendarClubSession,
    });
    expect(buildCardView(at(3_600_000), false).rsvp).toBe(true);
    expect(buildCardView(at(-3_600_000), false).rsvp).toBe(false);
  });

  it('has no compliance for an unplanned activity', () => {
    const entry: CalendarEntry = { kind: 'standalone', session: session() };
    const view = buildCardView(entry, true);
    expect(view.state).toBe('recorded');
    expect(view.compliance).toBeNull();
  });

  it('offers "Send to …" for each given app on an upcoming planned workout', () => {
    const entry: CalendarEntry = { kind: 'scheduled', scheduled: scheduled({ status: 'PENDING' }) };
    const sends = buildCardView(entry, false, ['garmin', 'wahoo']).menu.filter(
      (item) => item.id === 'send',
    );
    expect(sends.map((item) => item.providerId)).toEqual(['garmin', 'wahoo']);
    expect(sends[0].labelParams).toEqual({ app: 'Garmin Connect' });
  });

  it('offers no send on a missed workout', () => {
    const entry: CalendarEntry = { kind: 'scheduled', scheduled: scheduled({ status: 'PENDING' }) };
    const menu = buildCardView(entry, true, ['garmin']).menu;
    expect(menu.some((item) => item.id === 'send')).toBe(false);
  });
});
