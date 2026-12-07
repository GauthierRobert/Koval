import { CalendarClubSession } from '../../../../services/calendar.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { SavedSession } from '../../../../services/history.service';
import { CalendarEntry, formatDurationShort } from '../calendar.utils';

/** What the card tells at a glance. Each state maps to one tag (or none) and one surface. */
export type CardState =
  | 'planned'
  | 'missed'
  | 'done'
  | 'skipped'
  | 'recorded'
  | 'open'
  | 'going'
  | 'waitlist'
  | 'cancelled';

export type CardMenuId = 'skip' | 'reschedule' | 'copy' | 'delete' | 'link-plan' | 'link-club';

export interface CardMenuItem {
  id: CardMenuId;
  labelKey: string;
  testId: string;
  danger?: boolean;
}

export interface CardView {
  sport: string;
  title: string;
  titleKey: string | null;
  /** Start time, club sessions only. */
  time: string | null;
  trainingType: string | null;
  state: CardState;
  tagKey: string | null;
  /** Actual numbers once done, planned numbers before. */
  duration: string;
  tss: number | null;
  /** Planned numbers next to the actual ones of a completed workout. */
  planned: { duration: string; tss: number | null } | null;
  /** Actual / planned (duration, else TSS) in percent, once a planned workout is done. */
  compliance: number | null;
  clubName: string | null;
  participants: string | null;
  /** Session id whose analysis the card links to. */
  analysisId: string | null;
  /** The pending workout this card can complete, skip, move or delete. */
  workout: ScheduledWorkout | null;
  /** The workout this card can remove (any status). */
  removable: ScheduledWorkout | null;
  /** The recorded activity this card can link to a plan or club session. */
  session: SavedSession | null;
  clubSession: CalendarClubSession | null;
  draggable: boolean;
  menu: CardMenuItem[];
}

const TAGS: Partial<Record<CardState, string>> = {
  missed: 'CALENDAR_WEEK.STATUS_MISSED',
  done: 'CALENDAR_WEEK.STATUS_COMPLETED',
  skipped: 'CALENDAR_WEEK.STATUS_SKIPPED',
  waitlist: 'CALENDAR.TAG_WAITLIST',
  cancelled: 'CALENDAR.TAG_CANCELLED',
};

const MENU_DELETE: CardMenuItem = {
  id: 'delete',
  labelKey: 'CALENDAR.ACTION_REMOVE',
  testId: 'btn-delete',
  danger: true,
};

const MENU_COPY: CardMenuItem = {
  id: 'copy',
  labelKey: 'CALENDAR.ACTION_COPY',
  testId: 'btn-copy',
};

function tss(value: number | undefined | null): number | null {
  return value ? Math.round(value) : null;
}

function base(state: CardState): Omit<CardView, 'sport' | 'title' | 'duration' | 'tss'> {
  return {
    titleKey: null,
    time: null,
    trainingType: null,
    state,
    tagKey: TAGS[state] ?? null,
    planned: null,
    compliance: null,
    clubName: null,
    participants: null,
    analysisId: null,
    workout: null,
    removable: null,
    session: null,
    clubSession: null,
    draggable: false,
    menu: [],
  };
}

function scheduledView(sw: ScheduledWorkout, past: boolean): CardView {
  // MISSED (set nightly) stays actionable like a past PENDING workout: complete, skip or move.
  const pending = sw.status === 'PENDING' || sw.status === 'MISSED';
  const state: CardState = pending
    ? past || sw.status === 'MISSED'
      ? 'missed'
      : 'planned'
    : sw.status === 'COMPLETED'
      ? 'done'
      : 'skipped';
  const title = sw.trainingTitle || sw.title || '';
  return {
    ...base(state),
    sport: sw.sportType,
    title,
    titleKey: title ? null : 'CALENDAR_WEEK.WORKOUT_FALLBACK_TITLE',
    trainingType: sw.trainingType ?? null,
    duration: formatDurationShort(sw.totalDurationSeconds) || sw.duration || '',
    tss: tss(sw.tss),
    analysisId: sw.status === 'COMPLETED' ? (sw.sessionId ?? null) : null,
    workout: pending ? sw : null,
    removable: sw,
    draggable: pending,
    menu: pending
      ? [
          { id: 'skip', labelKey: 'CALENDAR.ACTION_SKIP', testId: 'btn-skip' },
          { id: 'reschedule', labelKey: 'CALENDAR.ACTION_MOVE', testId: 'btn-reschedule' },
          MENU_COPY,
          MENU_DELETE,
        ]
      : [MENU_COPY, MENU_DELETE],
  };
}

function participantsLabel(cs: CalendarClubSession): string {
  const count = cs.participantIds?.length ?? 0;
  return cs.maxParticipants ? `${count}/${cs.maxParticipants}` : String(count);
}

function clubView(cs: CalendarClubSession, linked: SavedSession | undefined): CardView {
  const state: CardState = cs.cancelled
    ? 'cancelled'
    : cs.onWaitingList
      ? 'waitlist'
      : cs.joined
        ? 'going'
        : 'open';
  const minutes = cs.durationMinutes ? cs.durationMinutes * 60 : 0;
  return {
    ...base(state),
    sport: cs.sport ?? 'CYCLING',
    title: cs.title,
    time: cs.scheduledAt?.slice(11, 16) || null,
    duration: linked ? formatDurationShort(linked.totalDuration) : formatDurationShort(minutes),
    tss: linked ? tss(linked.tss) : null,
    clubName: cs.clubName,
    participants: participantsLabel(cs),
    analysisId: linked?.id ?? null,
    clubSession: cs,
  };
}

function ratio(actual: number | undefined, planned: number | undefined): number | null {
  return actual && planned ? Math.round((actual / planned) * 100) : null;
}

/** How much of the plan was done: duration first (every sport has one), TSS as fallback. */
function compliance(entry: Extract<CalendarEntry, { kind: 'fused' }>): number | null {
  return (
    ratio(entry.session.totalDuration, entry.scheduled.totalDurationSeconds) ??
    ratio(entry.session.tss, entry.scheduled.tss)
  );
}

export function buildCardView(entry: CalendarEntry, past: boolean): CardView {
  switch (entry.kind) {
    case 'scheduled':
      return scheduledView(entry.scheduled, past);
    case 'fused': {
      const planned = scheduledView(entry.scheduled, past);
      return {
        ...planned,
        duration: formatDurationShort(entry.session.totalDuration),
        tss: tss(entry.session.tss),
        planned: { duration: planned.duration, tss: planned.tss },
        compliance: compliance(entry),
        analysisId: entry.session.id,
      };
    }
    case 'standalone':
      return {
        ...base('recorded'),
        sport: entry.session.sportType,
        title: entry.session.title,
        duration: formatDurationShort(entry.session.totalDuration),
        tss: tss(entry.session.tss),
        analysisId: entry.session.id,
        session: entry.session,
        menu: [
          { id: 'link-plan', labelKey: 'CALENDAR.ACTION_LINK_PLAN', testId: 'btn-link-plan' },
          { id: 'link-club', labelKey: 'CALENDAR.ACTION_LINK_CLUB', testId: 'btn-link-club' },
        ],
      };
    case 'club-session':
      return clubView(entry.clubSession, entry.linkedSession);
  }
}
