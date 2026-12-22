import { describe, expect, it } from 'vitest';
import { CalendarClubSession } from '../../../services/calendar.service';
import { ScheduledWorkout } from '../../../services/coach.service';
import { SavedSession } from '../../../services/history.service';
import { TrainingPlan } from '../../../models/plan.model';
import {
  buildEntriesByDay,
  buildRange,
  EMPTY_PREFS,
  filterClubSessions,
  formatDurationShort,
  isoWeek,
  periodTitle,
  planWeekAt,
  shiftAnchor,
  summarize,
} from './calendar.utils';
import { buildCardView } from './entry-card/calendar-entry-card.view';

const workout = (over: Partial<ScheduledWorkout> = {}): ScheduledWorkout => ({
  id: 'sw-1',
  trainingId: 't-1',
  athleteId: 'u-1',
  assignedBy: 'u-1',
  scheduledDate: '2026-12-02',
  status: 'PENDING',
  sportType: 'CYCLING',
  trainingTitle: 'Sweet spot',
  totalDurationSeconds: 3600,
  tss: 60,
  ...over,
});

const session = (over: Partial<SavedSession> = {}): SavedSession =>
  ({
    id: 's-1',
    title: 'Morning ride',
    date: new Date('2026-12-02T08:00:00'),
    totalDuration: 3000,
    tss: 50,
    sportType: 'CYCLING',
    ...over,
  }) as SavedSession;

const clubSession = (over: Partial<CalendarClubSession> = {}): CalendarClubSession => ({
  id: 'cs-1',
  clubId: 'c-1',
  clubName: 'Riders',
  title: 'Group ride',
  scheduledAt: '2026-12-02T18:00:00',
  participantIds: [],
  joined: false,
  onWaitingList: false,
  waitingListPosition: 0,
  ...over,
});

describe('buildRange', () => {
  it('builds the Monday-first week around the anchor', () => {
    const range = buildRange('week', new Date('2026-12-05T12:00:00'));
    expect(range.startKey).toBe('2026-11-30');
    expect(range.endKey).toBe('2026-12-06');
    expect(range.days).toHaveLength(7);
  });

  it('covers a month with only the weeks it needs', () => {
    const december = buildRange('month', new Date('2026-12-15T12:00:00'));
    expect(december.startKey).toBe('2026-11-30');
    expect(december.endKey).toBe('2027-01-03');
    expect(december.days).toHaveLength(35);
    // February 2027 starts on a Monday and fits exactly four weeks.
    expect(buildRange('month', new Date('2027-02-10T12:00:00')).days).toHaveLength(28);
  });

  it('steps a month from the 31st without skipping a month', () => {
    const next = shiftAnchor('month', new Date('2027-01-31T12:00:00'), 1);
    expect(next.getMonth()).toBe(1);
  });
});

describe('isoWeek', () => {
  it('numbers weeks the ISO way', () => {
    expect(isoWeek(new Date('2026-11-30T12:00:00'))).toBe(49);
    expect(isoWeek(new Date('2027-01-01T12:00:00'))).toBe(53);
  });
});

describe('buildEntriesByDay', () => {
  it('fuses a completed workout with the session that fulfilled it', () => {
    const byDay = buildEntriesByDay(
      [workout({ status: 'COMPLETED', sessionId: 's-1' })],
      [session()],
    );
    expect(byDay.get('2026-12-02')?.map((e) => e.kind)).toEqual(['fused']);
  });

  it('shows a club-linked session on its club session only', () => {
    const byDay = buildEntriesByDay([], [session({ clubSessionId: 'cs-1' })], [clubSession()]);
    const entries = byDay.get('2026-12-02') ?? [];
    expect(entries.map((e) => e.kind)).toEqual(['club-session']);
    expect(entries[0].kind === 'club-session' && entries[0].linkedSession?.id).toBe('s-1');
  });
});

describe('summarize', () => {
  it('counts plan and done separately and ignores skipped workouts', () => {
    const byDay = buildEntriesByDay(
      [
        workout({ id: 'a', status: 'COMPLETED', sessionId: 's-1' }),
        workout({ id: 'b' }),
        workout({ id: 'c', status: 'SKIPPED' }),
      ],
      [session(), session({ id: 's-2', tss: 20, totalDuration: 600 })],
    );
    const s = summarize(byDay.get('2026-12-02') ?? []);
    expect(s).toEqual({
      plannedSec: 7200,
      plannedTss: 120,
      doneSec: 3600,
      doneTss: 70,
      plannedCount: 2,
      doneCount: 2,
    });
  });
});

describe('filterClubSessions', () => {
  it('hides a recurring series, or one-off sessions, on request', () => {
    const sessions = [clubSession({ recurringTemplateId: 'rt-1' }), clubSession({ id: 'cs-2' })];
    expect(
      filterClubSessions(sessions, { ...EMPTY_PREFS, hiddenRecurringTemplateIds: ['rt-1'] }),
    ).toHaveLength(1);
    expect(filterClubSessions(sessions, { ...EMPTY_PREFS, hideSingleSessions: true })).toEqual([
      sessions[0],
    ]);
  });
});

describe('planWeekAt', () => {
  const plan = {
    id: 'p-1',
    title: 'Build',
    status: 'ACTIVE',
    startDate: '2026-11-23',
    durationWeeks: 4,
    weeks: [{ weekNumber: 2, label: 'Base', days: [] }],
  } as unknown as TrainingPlan;

  it('names the plan week a Monday falls in', () => {
    expect(planWeekAt([plan], new Date('2026-11-30T00:00:00'))).toEqual({
      id: 'p-1',
      title: 'Build',
      week: 2,
      totalWeeks: 4,
      label: 'Base',
    });
  });

  it('ignores drafts and weeks outside the plan', () => {
    expect(planWeekAt([{ ...plan, status: 'DRAFT' }], new Date('2026-11-30T00:00:00'))).toBeNull();
    expect(planWeekAt([plan], new Date('2026-12-21T00:00:00'))).toBeNull();
  });
});

describe('buildCardView', () => {
  it('flags a pending workout on a past day as missed, and lets it be moved', () => {
    const view = buildCardView({ kind: 'scheduled', scheduled: workout() }, true);
    expect(view.state).toBe('missed');
    expect(view.draggable).toBe(true);
    expect(view.menu.map((m) => m.id)).toEqual(['reschedule', 'skip', 'copy', 'delete']);
  });

  it('lets a completed workout be copied but not moved', () => {
    const view = buildCardView(
      { kind: 'scheduled', scheduled: workout({ status: 'COMPLETED' }) },
      true,
    );
    expect(view.menu.map((m) => m.id)).toEqual(['copy', 'delete']);
  });

  it('shows actual numbers on a completed workout, with the plan alongside', () => {
    const view = buildCardView(
      { kind: 'fused', scheduled: workout({ status: 'COMPLETED' }), session: session() },
      true,
    );
    expect(view.state).toBe('done');
    expect(view.tss).toBe(50);
    expect(view.planned).toEqual({ duration: '1h 00m', tss: 60 });
    expect(view.draggable).toBe(false);
  });

  it('reads a club session from the caller side', () => {
    expect(buildCardView({ kind: 'club-session', clubSession: clubSession() }, false).state).toBe(
      'open',
    );
    const waiting = buildCardView(
      { kind: 'club-session', clubSession: clubSession({ onWaitingList: true }) },
      false,
    );
    expect(waiting.state).toBe('waitlist');
    expect(waiting.time).toBe('18:00');
  });
});

describe('formatDurationShort', () => {
  it('never shows 60 minutes', () => {
    expect(formatDurationShort(3599)).toBe('59m');
    expect(formatDurationShort(3900)).toBe('1h 05m');
    expect(formatDurationShort(0)).toBe('');
  });
});

describe('periodTitle', () => {
  const format = (date: Date, pattern: string): string =>
    ({
      d: `${date.getDate()}`,
      'MMM d': `Dec ${date.getDate()}`,
      'd MMM': `${date.getDate()} déc.`,
    })[pattern] ?? 'décembre';
  const range = (mode: 'week' | 'month') => ({
    mode,
    periodStart: new Date(2026, 11, 21),
    periodEnd: new Date(2026, 11, 27),
  });

  it('writes the week in the order of the language', () => {
    expect(periodTitle(range('week'), format, 'en-US')).toBe('Dec 21 – 27');
    expect(periodTitle(range('week'), format, 'fr-FR')).toBe('21 – 27 déc.');
  });

  it('starts the month with a capital', () => {
    expect(periodTitle(range('month'), format, 'fr-FR')).toBe('Décembre');
  });
});
