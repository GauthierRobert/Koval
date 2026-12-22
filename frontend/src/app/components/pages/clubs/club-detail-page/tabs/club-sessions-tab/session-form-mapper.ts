import {
  ClubTrainingSession,
  CreateRecurringSessionData,
  CreateSessionData,
  RecurringSessionTemplate,
} from '../../../../../../services/club.service';
import { toDateKey } from '../../../../../../utils/date.utils';

/**
 * Open-ended form-record passed between the session modals and their mappers.
 * Kept as `Record<string, any>` (rather than `unknown`) so consumers can read
 * `form['title']`, `form['scheduledAt']` etc. without per-field casts. The
 * specific keys are validated structurally by `toSessionDto` / `toRecurringSessionDto`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SessionFormPayload = Record<string, any>;

export const DAYS_OF_WEEK = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
] as const;

function commonSessionFields(form: SessionFormPayload) {
  // Only a session kept for a group can open to the whole club later.
  const openToAll = !!form['clubGroupId'] && !!form['openToAll'];
  return {
    title: String(form['title']).trim(),
    sport: form['sport'],
    location: form['location'] || undefined,
    meetingPointLat: form['meetingPointLat'] ?? undefined,
    meetingPointLon: form['meetingPointLon'] ?? undefined,
    description: form['description'] || undefined,
    maxParticipants: form['maxParticipants'] || undefined,
    durationMinutes: form['durationMinutes'] || undefined,
    // The server replaces every field: a workout linked before must be sent back to stay.
    linkedTrainingId: form['linkedTrainingId'] || undefined,
    clubGroupId: form['clubGroupId'] || undefined,
    responsibleCoachId: form['responsibleCoachId'] || undefined,
    openToAll,
    openToAllDelayValue: openToAll ? form['openToAllDelayValue'] : undefined,
    openToAllDelayUnit: openToAll ? form['openToAllDelayUnit'] : undefined,
  };
}

export function toSessionDto(
  form: SessionFormPayload,
  category: 'SCHEDULED' | 'OPEN',
): CreateSessionData {
  return {
    category,
    ...commonSessionFields(form),
    scheduledAt: form['scheduledAt'] || undefined,
  };
}

export function toRecurringSessionDto(form: SessionFormPayload): CreateRecurringSessionData {
  return {
    category: 'SCHEDULED',
    ...commonSessionFields(form),
    dayOfWeek: form['dayOfWeek'],
    timeOfDay: form['timeOfDay'],
    endDate: form['endDate'] || undefined,
  };
}

function toDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${toDateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The fields a form opens with: empty, or those of the session or the series being changed. */
export function initialSessionForm(
  mode: 'once' | 'weekly',
  session: ClubTrainingSession | null,
  template: RecurringSessionTemplate | null,
): SessionFormPayload {
  const source = template ?? session;
  const when =
    mode === 'weekly'
      ? {
          dayOfWeek: template?.dayOfWeek ?? '',
          timeOfDay: template?.timeOfDay?.slice(0, 5) ?? '',
          endDate: template?.endDate ?? '',
        }
      : { scheduledAt: session?.scheduledAt ? toDatetimeLocal(session.scheduledAt) : '' };
  return {
    title: source?.title ?? '',
    sport: source?.sport || 'CYCLING',
    ...when,
    location: source?.location ?? '',
    meetingPointLat: source?.meetingPointLat ?? null,
    meetingPointLon: source?.meetingPointLon ?? null,
    description: source?.description ?? '',
    maxParticipants: source?.maxParticipants || '',
    durationMinutes: source?.durationMinutes || '',
    clubGroupId: source?.clubGroupId ?? '',
    responsibleCoachId: source?.responsibleCoachId ?? '',
    openToAll: source?.openToAll ?? false,
    openToAllDelayValue: source?.openToAllDelayValue || 2,
    openToAllDelayUnit: source?.openToAllDelayUnit || 'DAYS',
    linkedTrainingId: source?.linkedTrainingId,
  };
}
