import { SavedSession, sessionMovingSeconds } from '../../../services/history.service';
import { ComparisonSessionEntry } from '../../../services/session-comparison.service';
import { formatDuration, formatFixed } from '../../shared/format/format.utils';

/**
 * Pure logic behind the session comparison page: session identities (letter + colour) and metric
 * rows with deltas against the reference session. Takeaways live in comparison-insights.utils,
 * intervals and best efforts in comparison-blocks.utils. No Angular, so all of it is unit-tested.
 *
 * The first session of a comparison is the reference ("A"); every delta reads "this session
 * compared with A".
 */

/** Series colours, in session order. Charts draw on canvas, so these are concrete values. */
export const SESSION_COLORS = [1, 2, 3, 4].map((n) => `var(--series-${n})`);
export const SESSION_LETTERS = ['A', 'B', 'C', 'D'];
export const MAX_COMPARED_SESSIONS = 4;

/**
 * The comparison API gives total durations; the app shows moving time everywhere, so it is taken
 * from the activities already loaded when they know it.
 */
export function withMovingTime<T extends { id: string; totalDurationSeconds: number }>(
  sessions: T[],
  loaded: SavedSession[],
): T[] {
  const moving = new Map(loaded.map((s) => [s.id, sessionMovingSeconds(s)]));
  return sessions.map((s) => ({
    ...s,
    totalDurationSeconds: moving.get(s.id) || s.totalDurationSeconds,
  }));
}

export interface SessionIdentity {
  letter: string;
  color: string;
}

export function sessionIdentity(index: number): SessionIdentity {
  return {
    letter: SESSION_LETTERS[index % SESSION_LETTERS.length],
    color: SESSION_COLORS[index % SESSION_COLORS.length],
  };
}

/** How a difference reads: green/red when one direction is clearly better, neutral otherwise. */
export type DeltaTone = 'better' | 'worse' | 'neutral' | 'same';

export interface DeltaInfo {
  /** Signed difference in the metric's own unit, ready to print ("+12 W", "−0:08 /km"). */
  text: string;
  /** Signed relative difference against the reference, in percent. */
  pct: number;
  tone: DeltaTone;
}

/** One session's value inside a comparison bar list. */
export interface BarItem {
  letter: string;
  color: string;
  isReference: boolean;
  /** Formatted value, or null when the session has no data for this metric. */
  display: string | null;
  /** Bar length, 0-100, relative to the largest value of the row. */
  pct: number;
  delta: DeltaInfo | null;
  /** Optional secondary line (e.g. "5 min · 152 bpm"). */
  meta?: string;
}

export interface MetricRow {
  key: string;
  labelKey: string;
  hintKey?: string;
  unit: string;
  items: BarItem[];
}

type Better = 'higher' | 'lower' | null;

interface MetricDef {
  key: string;
  labelKey: string;
  hintKey?: string;
  unit: (sport: string) => string;
  /** Raw value used for bars (bigger = longer bar). Null / ≤0 = missing. */
  value: (s: ComparisonSessionEntry, sport: string) => number | null;
  format: (v: number, sport: string) => string;
  /** Signed difference as printed, from the two raw values. Defaults to format(|d|). */
  diff?: (value: number, reference: number, sport: string) => number;
  formatDiff?: (absDiff: number, sport: string) => string;
  better: Better;
  sports?: string[];
}

/** Differences smaller than this (relative) read as "about the same". */
const SAME_THRESHOLD_PCT = 1;

export const round = (v: number) => Math.round(v).toString();
const oneDecimal = (v: number) => formatFixed(v, 1);
const twoDecimals = (v: number) => formatFixed(v, 2);

/** Pace as "M:SS" — guards the "4:60" rounding edge case. */
export function formatPaceSeconds(totalSeconds: number): string {
  const rounded = Math.round(totalSeconds);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Seconds per km (running) or per 100 m (swimming) from a speed in m/s. */
export function paceFromSpeed(speedMs: number, sport: string): number {
  return (sport === 'SWIMMING' ? 100 : 1000) / speedMs;
}

export function positive(v: number | null | undefined): number | null {
  return v != null && v > 0 ? v : null;
}

/** Power (NP when known) divided by heart rate; speed (m/min) / HR for running. */
export function efficiencyFactor(s: ComparisonSessionEntry, sport: string): number | null {
  const hr = positive(s.avgHR);
  if (!hr) return null;
  if (sport === 'CYCLING') {
    const power = positive(s.normalizedPower) ?? positive(s.avgPower);
    return power ? power / hr : null;
  }
  if (sport === 'RUNNING') {
    const speed = positive(s.avgSpeed);
    return speed ? (speed * 60) / hr : null;
  }
  return null;
}

const METRICS: MetricDef[] = [
  {
    key: 'duration',
    labelKey: 'SESSION_COMPARE.METRIC_DURATION',
    unit: () => '',
    value: (s) => positive(s.totalDurationSeconds),
    format: (v) => formatDuration(v),
    better: null,
  },
  {
    key: 'distance',
    labelKey: 'SESSION_COMPARE.METRIC_DISTANCE',
    unit: (sport) => (sport === 'SWIMMING' ? 'm' : 'km'),
    value: (s) => positive(s.totalDistance),
    format: (v, sport) => (sport === 'SWIMMING' ? round(v) : oneDecimal(v / 1000)),
    better: null,
  },
  {
    key: 'tss',
    labelKey: 'SESSION_COMPARE.METRIC_TRAINING_LOAD',
    hintKey: 'SESSION_COMPARE.METRIC_TRAINING_LOAD_HINT',
    unit: () => 'TSS',
    value: (s) => positive(s.tss),
    format: round,
    better: null,
  },
  {
    key: 'if',
    labelKey: 'SESSION_COMPARE.METRIC_INTENSITY',
    hintKey: 'SESSION_COMPARE.METRIC_INTENSITY_HINT',
    unit: () => 'IF',
    value: (s) => positive(s.intensityFactor),
    format: twoDecimals,
    better: null,
  },
  {
    key: 'np',
    labelKey: 'SESSION_COMPARE.METRIC_NORM_POWER',
    hintKey: 'SESSION_COMPARE.METRIC_NORM_POWER_HINT',
    unit: () => 'W',
    value: (s) => positive(s.normalizedPower),
    format: round,
    better: null,
    sports: ['CYCLING'],
  },
  {
    key: 'avg-power',
    labelKey: 'SESSION_COMPARE.METRIC_AVG_POWER',
    unit: () => 'W',
    value: (s) => positive(s.avgPower),
    format: round,
    better: null,
    sports: ['CYCLING'],
  },
  {
    key: 'speed',
    labelKey: 'SESSION_COMPARE.METRIC_AVG_SPEED',
    unit: () => 'km/h',
    value: (s) => positive(s.avgSpeed),
    format: (v) => oneDecimal(v * 3.6),
    better: null,
    sports: ['CYCLING'],
  },
  {
    key: 'pace',
    labelKey: 'SESSION_COMPARE.METRIC_AVG_PACE',
    unit: (sport) => (sport === 'SWIMMING' ? '/100m' : '/km'),
    // Bars use speed so a faster session gets the longer bar; text shows pace.
    value: (s) => positive(s.avgSpeed),
    format: (v, sport) => formatPaceSeconds(paceFromSpeed(v, sport)),
    diff: (v, ref, sport) => paceFromSpeed(v, sport) - paceFromSpeed(ref, sport),
    formatDiff: (d) => formatPaceSeconds(d),
    better: 'higher',
    sports: ['RUNNING', 'SWIMMING'],
  },
  {
    key: 'hr',
    labelKey: 'SESSION_COMPARE.METRIC_AVG_HR',
    unit: () => 'bpm',
    value: (s) => positive(s.avgHR),
    format: round,
    better: null,
  },
  {
    key: 'cadence',
    labelKey: 'SESSION_COMPARE.METRIC_AVG_CAD',
    unit: (sport) => (sport === 'CYCLING' ? 'rpm' : 'spm'),
    value: (s) => positive(s.avgCadence),
    format: round,
    better: null,
  },
  {
    key: 'efficiency',
    labelKey: 'SESSION_COMPARE.METRIC_EFFICIENCY',
    hintKey: 'SESSION_COMPARE.METRIC_EFFICIENCY_HINT',
    unit: () => '',
    value: (s, sport) => efficiencyFactor(s, sport),
    format: twoDecimals,
    better: 'higher',
    sports: ['CYCLING', 'RUNNING'],
  },
  {
    key: 'rpe',
    labelKey: 'SESSION_COMPARE.METRIC_RPE',
    unit: () => '/10',
    value: (s) => positive(s.rpe),
    format: round,
    better: null,
  },
];

function toneFor(pct: number, better: Better): DeltaTone {
  if (Math.abs(pct) < SAME_THRESHOLD_PCT) return 'same';
  if (!better) return 'neutral';
  const up = pct > 0;
  return up === (better === 'higher') ? 'better' : 'worse';
}

/**
 * Builds a bar list from raw values: bar lengths share the row's maximum and every non-reference
 * value gets a delta against index 0. Shared by metric cards, intervals and best efforts.
 */
export function buildBarItems(
  values: (number | null)[],
  format: (v: number) => string,
  opts: {
    better?: Better;
    diff?: (value: number, reference: number) => number;
    formatDiff?: (absDiff: number) => string;
    unit?: string;
    meta?: (index: number) => string | undefined;
  } = {},
): BarItem[] {
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  const ref = values[0];
  const unit = opts.unit ? ` ${opts.unit}` : '';
  return values.map((v, i) => {
    const id = sessionIdentity(i);
    let delta: DeltaInfo | null = null;
    if (i > 0 && v != null && ref != null && ref > 0) {
      const pct = ((v - ref) / ref) * 100;
      const d = opts.diff ? opts.diff(v, ref) : v - ref;
      const fmt = opts.formatDiff ?? format;
      const sign = d > 0 ? '+' : d < 0 ? '−' : '±';
      delta = {
        text: `${sign}${fmt(Math.abs(d))}${unit}`,
        pct,
        tone: toneFor(pct, opts.better ?? null),
      };
    }
    return {
      letter: id.letter,
      color: id.color,
      isReference: i === 0,
      display: v == null ? null : format(v),
      pct: v == null || max <= 0 ? 0 : (v / max) * 100,
      delta,
      meta: opts.meta?.(i),
    };
  });
}

/** Metric rows for the overview: only metrics at least two sessions actually have. */
export function buildMetricRows(sessions: ComparisonSessionEntry[], sport: string): MetricRow[] {
  return METRICS.filter((m) => !m.sports || m.sports.includes(sport))
    .map((m) => {
      const values = sessions.map((s) => m.value(s, sport));
      return {
        key: m.key,
        labelKey: m.labelKey,
        hintKey: m.hintKey,
        unit: m.unit(sport),
        present: values.filter((v) => v != null).length,
        items: buildBarItems(values, (v) => m.format(v, sport), {
          better: m.better,
          diff: m.diff ? (v, r) => m.diff!(v, r, sport) : undefined,
          formatDiff: m.formatDiff ? (d) => m.formatDiff!(d, sport) : undefined,
          unit: m.unit(sport),
        }),
      };
    })
    .filter((row) => row.present >= 2)
    .map(({ present: _present, ...row }) => row);
}
