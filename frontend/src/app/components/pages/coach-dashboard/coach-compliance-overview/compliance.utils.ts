import { AthleteCompliance } from '../../../../services/coach-planning.service';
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

/** Hours with one decimal ("1.5 h"); 0 → "0 h". */
export function formatHours(seconds: number): string {
  const hours = Math.round((seconds / 3600) * 10) / 10;
  return `${hours} h`;
}

export interface ComplianceTotals {
  planned: number;
  completed: number;
  missed: number;
  skipped: number;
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

export type AttentionGroup = 'attention' | 'on-track' | 'idle';

export interface ComplianceSection {
  key: AttentionGroup;
  rows: AthleteCompliance[];
}

/**
 * Splits the roster for the overview: below 80 % first ("needs attention", worst first), then
 * on track, then athletes with nothing due yet. Empty sections are left out.
 */
export function groupByAttention(rows: AthleteCompliance[]): ComplianceSection[] {
  const sorted = sortByAttention(rows);
  const pick = (key: AttentionGroup): ComplianceSection => ({
    key,
    rows: sorted.filter((r) => attentionGroup(r) === key),
  });
  return [pick('attention'), pick('on-track'), pick('idle')].filter((s) => s.rows.length > 0);
}

export function attentionGroup(row: AthleteCompliance): AttentionGroup {
  const tone = complianceTone(row.compliancePercent);
  if (tone === 'none') return 'idle';
  return tone === 'good' ? 'on-track' : 'attention';
}
