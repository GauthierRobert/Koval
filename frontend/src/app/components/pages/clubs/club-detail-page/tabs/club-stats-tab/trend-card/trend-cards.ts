import { ClubExtendedStats, WeeklyTrend } from '../../../../../../../services/club.service';
import { formatDayHeader, formatWeekRange } from '../../../../../../../utils/date.utils';
import { uiLocale } from '../../../../../../../utils/locale.util';
import { parseServerDay } from '../../../../../../../utils/server-text/server-date.util';
import { formatDuration } from '../../../../../../shared/format/format.utils';

export interface TrendBar {
  /** First day of the week, for the axis. */
  label: string;
  /** The whole week. */
  week: string;
  display: string;
  height: number;
}

/** One figure of the club, with the last four weeks as bars. */
export interface TrendCard {
  labelKey: string;
  value: string;
  note?: { key: string; params: Record<string, string | number> };
  /** The figure is the running week's (the last bar), not the four weeks together. */
  ofLastWeek: boolean;
  bars: TrendBar[];
}

type TrendKey = 'totalTss' | 'totalHours' | 'sessionCount' | 'attendanceRate' | 'signUpRate';

const whole = (v: number) => Math.round(v).toLocaleString(uiLocale());
const hours = (v: number) => formatDuration(v * 3600);
const rate = (v: number) =>
  v.toLocaleString(uiLocale(), { style: 'percent', maximumFractionDigits: 0 });

/** What the members trained in the running week. */
export function weekCards(s: ClubExtendedStats): TrendCard[] {
  const card = (labelKey: string, key: TrendKey, value: number, format: (v: number) => string) => ({
    labelKey,
    value: format(value),
    ofLastWeek: true,
    bars: barsOf(s.weeklyTrends, key, format),
  });
  return [
    card('CLUB_STATS.TRAINING_TIME', 'totalHours', s.totalDurationHours, hours),
    card('CLUB_STATS.STAT_SESSIONS', 'sessionCount', s.totalSessions, whole),
    {
      ...card('CLUB_STATS.TOTAL_TSS', 'totalTss', s.totalTss, whole),
      note: { key: 'CLUB_STATS.AVG_PER_MEMBER', params: { value: whole(s.avgTssPerMember) } },
    },
  ];
}

/** How many members come to the club's sessions, over four weeks: a running week says too little. */
export function attendanceCards(s: ClubExtendedStats): TrendCard[] {
  const cards: TrendCard[] = [];
  if (s.signUpRate != null) {
    cards.push({
      labelKey: 'CLUB_STATS.SIGN_UP_RATE',
      value: rate(s.signUpRate),
      ofLastWeek: false,
      bars: barsOf(s.weeklyTrends, 'signUpRate', rate, 1),
    });
  }
  cards.push({
    labelKey: 'CLUB_STATS.ATTENDANCE_RATE',
    value: rate(s.attendanceRate),
    note: s.totalSignUps
      ? {
          key: 'CLUB_STATS.SHOWED_UP',
          params: { attended: s.totalAttended ?? 0, signedUp: s.totalSignUps },
        }
      : undefined,
    ofLastWeek: false,
    bars: barsOf(s.weeklyTrends, 'attendanceRate', rate, 1),
  });
  return cards;
}

function barsOf(
  trends: readonly WeeklyTrend[] | undefined,
  key: TrendKey,
  format: (v: number) => string,
  top?: number,
): TrendBar[] {
  const values = (trends ?? []).map((t) => t[key] ?? 0);
  const max = top ?? (Math.max(...values, 0) || 1);
  return (trends ?? []).map((t, i) => ({
    ...weekTexts(t.weekLabel),
    display: format(values[i]),
    // Keep a sliver visible for zero weeks so the baseline reads as data, not a gap.
    height: Math.max((values[i] / max) * 100, 2),
  }));
}

/** "10 Nov - 16 Nov", as the API writes a week, in the words of the app. */
function weekTexts(label: string): Pick<TrendBar, 'label' | 'week'> {
  const start = parseServerDay(label);
  if (!start) return { label, week: label };
  return { label: formatDayHeader(start, 'date'), week: formatWeekRange(start) };
}
