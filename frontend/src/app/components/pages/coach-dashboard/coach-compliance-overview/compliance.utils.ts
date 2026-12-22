import { AthleteCompliance } from '../../../../services/coach-planning.service';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { getMonday, toDateKey } from '../../../../utils/date.utils';

export type ComplianceTone = 'good' | 'warn' | 'bad' | 'none';

/** Monday (YYYY-MM-DD) of the week `weeks` away from the week containing `from`. */
export function weekStartKey(from: Date, weeks = 0): string {
  const monday = getMonday(from);
  monday.setDate(monday.getDate() + weeks * 7);
  return toDateKey(monday);
}

/** Shift a YYYY-MM-DD Monday key by whole weeks. */
export function shiftWeekKey(key: string, weeks: number): string {
  return weekStartKey(new Date(key + 'T00:00:00'), weeks);
}

/** ≥ 80 % good, ≥ 50 % warn, below bad; nothing due yet → none. */
export function complianceTone(percent: number | null | undefined): ComplianceTone {
  if (percent == null) return 'none';
  if (percent >= 80) return 'good';
  if (percent >= 50) return 'warn';
  return 'bad';
}

export interface WeekProgress {
  key: string;
  params: { done: number; due: number; planned: number; left: number };
}

/**
 * How a week is going, in words that say what the numbers are out of: the workouts due so far
 * while the week runs ("5 of 6 done so far · 2 to come"), the whole plan once it is over.
 */
export function weekProgress(c: { completed: number; due: number; planned: number }): WeekProgress {
  const params = { done: c.completed, due: c.due, planned: c.planned, left: c.planned - c.due };
  if (c.due === 0) return { key: 'COACH_PAGE.PLANNED_ONLY', params };
  if (c.due >= c.planned) return { key: 'COACH_PAGE.DONE_OF', params };
  return { key: 'COACH_PAGE.DONE_SO_FAR', params };
}

/** Workouts of the week that did not happen: missed, skipped, or planned on a day now past. */
export function notDone(
  workouts: readonly ScheduledWorkout[],
  todayKey = toDateKey(new Date()),
): ScheduledWorkout[] {
  return workouts
    .filter(
      (w) =>
        !w.isClubSession &&
        (w.status === 'MISSED' ||
          w.status === 'SKIPPED' ||
          (w.status === 'PENDING' && w.scheduledDate < todayKey)),
    )
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
}

export interface ComplianceTotals {
  planned: number;
  completed: number;
  missed: number;
  skipped: number;
  due: number;
  /** completed / due over the whole roster, null when nothing is due. */
  compliancePercent: number | null;
}

/** Roster totals: compliance is total completed over total due, not an average of percentages. */
export function rosterTotals(rows: AthleteCompliance[]): ComplianceTotals {
  let planned = 0;
  let completed = 0;
  let missed = 0;
  let skipped = 0;
  let due = 0;
  for (const r of rows) {
    planned += r.planned;
    completed += r.completed;
    missed += r.missed;
    skipped += r.skipped;
    due += r.due;
  }
  return {
    planned,
    completed,
    missed,
    skipped,
    due,
    compliancePercent: due > 0 ? Math.round((completed * 100) / due) : null,
  };
}

/** Athletes needing attention first (lowest compliance), nothing-due last, then by name. */
export function sortByAttention(rows: AthleteCompliance[]): AthleteCompliance[] {
  return [...rows].sort((a, b) => {
    const pa = a.compliancePercent ?? Number.POSITIVE_INFINITY;
    const pb = b.compliancePercent ?? Number.POSITIVE_INFINITY;
    if (pa !== pb) return pa - pb;
    return (a.displayName ?? '').localeCompare(b.displayName ?? '');
  });
}

export type AttentionGroup = 'attention' | 'no-plan' | 'on-track' | 'idle';

export interface ComplianceSection {
  key: AttentionGroup;
  rows: AthleteCompliance[];
}

/**
 * Splits the roster for the overview: below 80 % first ("needs attention", worst first), then
 * athletes without any workout this week (they need a plan), on track, and nothing due yet.
 * Empty sections are left out.
 */
export function groupByAttention(rows: AthleteCompliance[]): ComplianceSection[] {
  const sorted = sortByAttention(rows);
  const pick = (key: AttentionGroup): ComplianceSection => ({
    key,
    rows: sorted.filter((r) => attentionGroup(r) === key),
  });
  return [pick('attention'), pick('no-plan'), pick('on-track'), pick('idle')].filter(
    (s) => s.rows.length > 0,
  );
}

export function attentionGroup(row: AthleteCompliance): AttentionGroup {
  if (row.planned === 0) return 'no-plan';
  const tone = complianceTone(row.compliancePercent);
  if (tone === 'none') return 'idle';
  return tone === 'good' ? 'on-track' : 'attention';
}
