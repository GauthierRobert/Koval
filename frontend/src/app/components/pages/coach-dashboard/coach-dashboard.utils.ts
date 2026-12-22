import { PmcDataPoint } from '../../../services/metrics.service';
import { SavedSession, sessionMovingSeconds } from '../../../services/history.service';
import { SessionData } from '../../../models/session-types.model';
import { formatDuration } from '../../shared/format/format.utils';
import { formatWeekRange, getMonday, getSunday } from '../../../utils/date.utils';

export const PMC_WINDOW_DAYS = 90;
export const VOLUME_WINDOW_DAYS = 70;
export const PROJECTION_DAYS = 30;

export interface AthleteMetrics {
  ctl: number;
  atl: number;
  tsb: number;
  ctlTrend: number;
  atlTrend: number;
}

export { toDateKey, dateOffsetKey } from '../../../utils/date.utils';

/** @deprecated Use {@link getMonday} from `utils/date.utils`. */
export const getMondayOfWeek = getMonday;
/** @deprecated Use {@link getSunday} from `utils/date.utils`. */
export const getSundayOfWeek = getSunday;
/** @deprecated Use {@link formatWeekRange} from `utils/date.utils`. */
export const formatScheduleWeekLabel = formatWeekRange;

export function deriveAthleteMetrics(data: PmcDataPoint[]): AthleteMetrics | null {
  if (!data.length) return null;
  const real = data.filter((d) => !d.predicted);
  if (!real.length) return null;
  const latest = real[real.length - 1];
  // Over 7 days, like the Form page the coach can open from here.
  const weekAgo = real.length > 7 ? real[real.length - 8] : null;
  return {
    ctl: latest?.ctl ?? 0,
    atl: latest?.atl ?? 0,
    tsb: latest?.tsb ?? 0,
    ctlTrend: weekAgo ? latest.ctl - weekAgo.ctl : 0,
    atlTrend: weekAgo ? latest.atl - weekAgo.atl : 0,
  };
}

export function buildProjectionTssMap(
  workouts: ReadonlyArray<{
    status?: string;
    tss?: number;
    scheduledDate: string;
    sportType?: string;
  }>,
): Map<string, Record<string, number>> {
  const m = new Map<string, Record<string, number>>();
  for (const w of workouts) {
    if (w.status === 'PENDING' && w.tss) {
      const sport = w.sportType || 'CYCLING';
      const day = m.get(w.scheduledDate) ?? {};
      day[sport] = (day[sport] ?? 0) + w.tss;
      m.set(w.scheduledDate, day);
    }
  }
  return m;
}

interface RawSessionDetail {
  id: string;
  title: string;
  totalDurationSeconds: number;
  movingTimeSeconds?: number | null;
  avgPower: number;
  avgHR: number;
  avgCadence: number;
  avgSpeed?: number;
  blockSummaries?: SavedSession['blockSummaries'];
  sportType: SavedSession['sportType'];
  completedAt: string | number | Date;
  tss?: number | null;
  intensityFactor?: number | null;
  fitFileId?: string | null;
  stravaActivityId?: string | null;
}

export function mapSessionToSavedSession(s: RawSessionDetail): SavedSession {
  return {
    id: s.id,
    title: s.title,
    totalDuration: s.totalDurationSeconds,
    movingTime: s.movingTimeSeconds ?? undefined,
    avgPower: s.avgPower,
    avgHR: s.avgHR,
    avgCadence: s.avgCadence,
    avgSpeed: s.avgSpeed || 0,
    blockSummaries: s.blockSummaries || [],
    history: [],
    sportType: s.sportType,
    date: new Date(s.completedAt),
    syncedToStrava: false,
    syncedToGarmin: false,
    tss: s.tss ?? undefined,
    intensityFactor: s.intensityFactor ?? undefined,
    fitFileId: s.fitFileId ?? undefined,
    stravaActivityId: s.stravaActivityId ?? undefined,
  };
}

/** Filters athletes by tag, club and a free-text query on name / alias (null or blank = no filter). */
export function filterAthletes<
  T extends { groups?: string[]; clubs?: string[]; displayName?: string; alias?: string },
>(athletes: T[], tagFilter: string | null, clubFilter: string | null, query = ''): T[] {
  let result = athletes;
  if (tagFilter) result = result.filter((a) => a.groups?.includes(tagFilter));
  if (clubFilter) result = result.filter((a) => a.clubs?.includes(clubFilter));
  const q = normalizeSearch(query);
  if (q) {
    result = result.filter(
      (a) =>
        normalizeSearch(a.displayName ?? '').includes(q) ||
        normalizeSearch(a.alias ?? '').includes(q),
    );
  }
  return result;
}

/** Lower case, accents removed, trimmed: "Élodie " → "elodie". */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Up to two initials from a display name ("Anna van Dijk" → "AD"); "?" when empty. */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** A row of the athlete's session list. The API also sends the moving time (pauses left out). */
export type CoachSession = SessionData & { movingTimeSeconds?: number | null };

/** "1h 05m" / "45m" spent moving, the duration shown for a recorded session everywhere. */
export function sessionDuration(s: CoachSession): string {
  return formatDuration(
    sessionMovingSeconds({
      movingTime: s.movingTimeSeconds ?? undefined,
      totalDuration: s.totalDurationSeconds,
    }),
  );
}

export type { SessionData };
