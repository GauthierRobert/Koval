import { CalendarClubSession } from '../../../../services/calendar.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { SYNC_PROVIDER_NAMES, SyncProviderId } from '../../../../services/workout-sync.service';
import { SavedSession, sessionMovingSeconds } from '../../../../services/history.service';
import { UiIconName } from '../../../shared/icon/ui-icon.shapes';
import { formatTimeOfDay } from '../../../../utils/date.utils';
import { CalendarEntry } from '../calendar.utils';
import { formatDuration } from '../../../shared/format/format.utils';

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

export type CardMenuId =
  | 'complete'
  | 'skip'
  | 'unskip'
  | 'reschedule'
  | 'send'
  | 'copy'
  | 'delete'
  | 'link-plan'
  | 'link-club';

export interface CardMenuItem {
  id: CardMenuId;
  labelKey: string;
  icon: UiIconName;
  testId: string;
  danger?: boolean;
  /** Translation parameters of the label. */
  labelParams?: Record<string, string>;
  /** The app a 'send' item sends the workout to. */
  providerId?: SyncProviderId;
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
  /** The pending workout this card can complete, skip, move or delete. */
  workout: ScheduledWorkout | null;
  /** The workout this card can remove (any status). */
  removable: ScheduledWorkout | null;
  /** The recorded activity this card can link to a plan or club session. */
  session: SavedSession | null;
  clubSession: CalendarClubSession | null;
  /** The athlete can still join or leave the club session: it is on and has not started. */
  rsvp: boolean;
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
  icon: 'trash',
  testId: 'btn-delete',
  danger: true,
};

const MENU_COPY: CardMenuItem = {
  id: 'copy',
  labelKey: 'CALENDAR.ACTION_COPY',
  icon: 'copy',
  testId: 'btn-copy',
};

/** Skipped by mistake, or done after all. */
const MENU_COMPLETE: CardMenuItem = {
  id: 'complete',
  labelKey: 'CALENDAR.ACTION_COMPLETE',
  icon: 'check',
  testId: 'btn-complete-skipped',
};

const MENU_UNSKIP: CardMenuItem = {
  id: 'unskip',
  labelKey: 'CALENDAR.ACTION_UNSKIP',
  icon: 'calendar',
  testId: 'btn-unskip',
};

const PENDING_MENU: CardMenuItem[] = [
  {
    id: 'reschedule',
    labelKey: 'CALENDAR.ACTION_MOVE',
    icon: 'calendar',
    testId: 'btn-reschedule',
  },
  { id: 'skip', labelKey: 'CALENDAR.ACTION_SKIP', icon: 'skip-forward', testId: 'btn-skip' },
];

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
    workout: null,
    removable: null,
    session: null,
    clubSession: null,
    rsvp: false,
    draggable: false,
    menu: [],
  };
}

/** "Send to Garmin / Wahoo / …": sends the planned workout to the app on its date, right now. */
function sendItems(providers: SyncProviderId[]): CardMenuItem[] {
  return providers.map((providerId) => ({
    id: 'send',
    labelKey: 'CALENDAR.ACTION_SEND_TO_APP',
    icon: 'send',
    labelParams: { app: SYNC_PROVIDER_NAMES[providerId] },
    testId: `btn-send-${providerId}`,
    providerId,
  }));
}

function scheduledView(sw: ScheduledWorkout, past: boolean, sendTo: SyncProviderId[]): CardView {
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
    duration: durationText(sw.totalDurationSeconds) || sw.duration || '',
    tss: tss(sw.tss),
    workout: pending ? sw : null,
    removable: sw,
    draggable: pending,
    menu: pending
      ? [
          ...PENDING_MENU,
          // Apps only take upcoming workouts: not a missed one.
          ...(state === 'planned' ? sendItems(sendTo) : []),
          MENU_COPY,
          MENU_DELETE,
        ]
      : [...(state === 'skipped' ? [MENU_UNSKIP, MENU_COMPLETE] : []), MENU_COPY, MENU_DELETE],
  };
}

/** Nothing on the card when the time is not known (never "0 min"). */
function durationText(seconds: number | null | undefined): string {
  return seconds ? formatDuration(seconds) : '';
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
    time: formatTimeOfDay(cs.scheduledAt) || null,
    duration: linked ? durationText(sessionMovingSeconds(linked)) : durationText(minutes),
    tss: linked ? tss(linked.tss) : null,
    clubName: cs.clubName,
    participants: cs.cancelled ? null : participantsLabel(cs),
    clubSession: cs,
    rsvp: !cs.cancelled && new Date(cs.scheduledAt).getTime() > Date.now(),
  };
}

function ratio(actual: number | undefined, planned: number | undefined): number | null {
  return actual && planned ? Math.round((actual / planned) * 100) : null;
}

/** How much of the plan was done: duration first (every sport has one), TSS as fallback. */
function compliance(entry: Extract<CalendarEntry, { kind: 'fused' }>): number | null {
  return (
    ratio(sessionMovingSeconds(entry.session), entry.scheduled.totalDurationSeconds) ??
    ratio(entry.session.tss, entry.scheduled.tss)
  );
}

/**
 * @param sendTo the athlete's connected apps this workout can be sent to (empty when the card is
 *   not the viewer's own workout)
 */
export function buildCardView(
  entry: CalendarEntry,
  past: boolean,
  sendTo: SyncProviderId[] = [],
): CardView {
  switch (entry.kind) {
    case 'scheduled':
      return scheduledView(entry.scheduled, past, sendTo);
    case 'fused': {
      const planned = scheduledView(entry.scheduled, past, []);
      return {
        ...planned,
        duration: durationText(sessionMovingSeconds(entry.session)),
        tss: tss(entry.session.tss),
        planned: { duration: planned.duration, tss: planned.tss },
        compliance: compliance(entry),
      };
    }
    case 'standalone':
      return {
        ...base('recorded'),
        sport: entry.session.sportType,
        title: entry.session.title,
        duration: durationText(sessionMovingSeconds(entry.session)),
        tss: tss(entry.session.tss),
        session: entry.session,
        menu: [
          {
            id: 'link-plan',
            labelKey: 'CALENDAR.ACTION_LINK_PLAN',
            icon: 'calendar-check',
            testId: 'btn-link-plan',
          },
          {
            id: 'link-club',
            labelKey: 'CALENDAR.ACTION_LINK_CLUB',
            icon: 'users',
            testId: 'btn-link-club',
          },
        ],
      };
    case 'club-session':
      return clubView(entry.clubSession, entry.linkedSession);
  }
}
