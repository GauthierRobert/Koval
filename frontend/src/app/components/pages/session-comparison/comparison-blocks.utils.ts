import {
  ComparisonAlignedBlock,
  ComparisonSessionEntry,
} from '../../../services/session-comparison.service';
import { formatTimeText } from '../../shared/format/format.utils';
import { BarItem, buildBarItems, positive, round } from './comparison.utils';

/** Bar rows for the power tab (best efforts) and the intervals tab. */

// ── Best efforts (cycling power curve) ───────────────────────────

const BEST_EFFORT_DURATIONS = [
  { seconds: 5, label: '5 s' },
  { seconds: 30, label: '30 s' },
  { seconds: 60, label: '1 min' },
  { seconds: 300, label: '5 min' },
  { seconds: 600, label: '10 min' },
  { seconds: 1200, label: '20 min' },
  { seconds: 3600, label: '1 h' },
];

export interface BestEffortRow {
  label: string;
  items: BarItem[];
}

export function buildBestEfforts(sessions: ComparisonSessionEntry[]): BestEffortRow[] {
  return BEST_EFFORT_DURATIONS.map((d) => ({
    label: d.label,
    values: sessions.map((s) => positive(s.powerCurve?.[String(d.seconds)])),
  }))
    .filter((r) => r.values.filter((v) => v != null).length >= 2)
    .map((r) => ({ label: r.label, items: buildBarItems(r.values, round, { unit: 'W' }) }));
}

export function hasPowerCurves(sessions: ComparisonSessionEntry[]): boolean {
  return sessions.filter((s) => Object.keys(s.powerCurve ?? {}).length > 0).length >= 2;
}

// ── Intervals ────────────────────────────────────────────────────

const WORK_TYPES = new Set(['INTERVAL', 'STEADY', 'RAMP']);

export interface IntervalRow {
  key: string;
  label: string;
  type: string;
  isWork: boolean;
  /** Target power of the reference block, 0 when none. */
  targetPower: number;
  metric: 'power' | 'hr';
  items: BarItem[];
}

/**
 * One row per aligned block. Power is compared when any session has it, heart rate otherwise.
 * Cells are matched to sessions by id so a reordered backend response cannot shift columns.
 */
export function buildIntervalRows(
  blocks: ComparisonAlignedBlock[],
  sessions: ComparisonSessionEntry[],
): IntervalRow[] {
  return blocks.map((block, bi) => {
    const cells = sessions.map(
      (s) => block.perSession.find((c) => c.sessionId === s.id && c.present) ?? null,
    );
    const metric = cells.some((c) => c && c.actualPower > 0) ? 'power' : 'hr';
    const values = cells.map((c) =>
      c ? positive(metric === 'power' ? c.actualPower : c.actualHR) : null,
    );
    const ref = cells[0];
    return {
      key: `${bi}-${block.label}`,
      label: block.label,
      type: block.type,
      isWork: WORK_TYPES.has(block.type),
      targetPower: ref?.targetPower ?? 0,
      metric,
      items: buildBarItems(values, round, {
        unit: metric === 'power' ? 'W' : 'bpm',
        meta: (i) => {
          const c = cells[i];
          if (!c) return undefined;
          const parts = [formatTimeText(c.durationSeconds)];
          if (metric === 'power' && c.actualHR > 0) parts.push(`${Math.round(c.actualHR)} bpm`);
          return parts.join(' · ');
        },
      }),
    };
  });
}

/** Mean power (or HR) difference against the reference over the intervals both sessions did. */
export function averageIntervalDelta(rows: IntervalRow[], sessionIndex: number): number | null {
  const pcts = rows
    .map((r) => r.items[sessionIndex]?.delta?.pct)
    .filter((p): p is number => p != null);
  if (!pcts.length) return null;
  return pcts.reduce((a, b) => a + b, 0) / pcts.length;
}
