import { SavedSession, sessionMovingSeconds } from '../../../../services/history.service';
import { formatPaceValue } from './series';
import { formatDuration, formatFixed } from '../../../shared/format/format.utils';
import { percentSign } from '../../../../utils/percent.util';

/** How far back "usual" looks, and how many sessions it takes to have one. */
const USUAL_DAYS = 42;
const USUAL_MIN_SESSIONS = 4;
/** Load within this share of the usual one reads as "about the same". */
const SAME_LOAD = 0.15;

export interface UsualFigure {
  labelKey: string;
  /** Signed difference with its unit ("+37%", "−12 W"). */
  delta: string;
  /** The usual value with its unit ("92 TSS"). */
  usual: string;
}

export interface UsualComparison {
  /** Sessions the usual values come from. */
  count: number;
  /** Load against the usual one; null when loads are unknown. */
  level: 'bigger' | 'same' | 'lighter' | null;
  figures: UsualFigure[];
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const signed = (n: number, decimals = 0) =>
  (n > 0 ? '+' : n < 0 ? '−' : '±') + formatFixed(Math.abs(n), decimals);

/**
 * The session against the athlete's own usual one: the median of their same-sport sessions of
 * the six weeks before it. Null without enough of them, so nothing is ever made up.
 */
export function compareWithUsual(
  session: SavedSession,
  recent: readonly SavedSession[],
): UsualComparison | null {
  const at = new Date(session.date).getTime();
  const from = at - USUAL_DAYS * 86_400_000;
  const past = recent.filter((s) => {
    const t = new Date(s.date).getTime();
    return s.id !== session.id && s.sportType === session.sportType && t < at && t >= from;
  });
  if (past.length < USUAL_MIN_SESSIONS) return null;

  /** The session's value and the usual one, when both are known. */
  const pair = (read: (s: SavedSession) => number | null | undefined) => {
    const now = read(session);
    const known = past.map(read).filter((v): v is number => v != null && v > 0);
    return now && now > 0 && known.length >= USUAL_MIN_SESSIONS
      ? { now, usual: median(known) }
      : null;
  };

  const figures: UsualFigure[] = [];
  const load = pair((s) => s.tss);
  if (load) {
    figures.push({
      labelKey: 'ANALYSIS.HERO.LOAD',
      delta: `${signed(Math.round((load.now / load.usual - 1) * 100))}${percentSign()}`,
      usual: `${Math.round(load.usual)} TSS`,
    });
  }
  const time = pair(sessionMovingSeconds);
  if (time) {
    figures.push({
      labelKey: 'ANALYSIS.HERO.DURATION',
      delta: `${signed(Math.round((time.now - time.usual) / 60))} min`,
      usual: formatDuration(time.usual),
    });
  }
  figures.push(...effortFigure(session.sportType, pair));
  const hr = pair((s) => s.avgHR);
  if (hr) {
    figures.push({
      labelKey: 'ANALYSIS.HERO.AVG_HR',
      delta: `${signed(Math.round(hr.now) - Math.round(hr.usual))} bpm`,
      usual: `${Math.round(hr.usual)} bpm`,
    });
  }
  if (figures.length === 0) return null;

  const ratio = load ? load.now / load.usual - 1 : null;
  const level =
    ratio == null ? null : ratio > SAME_LOAD ? 'bigger' : ratio < -SAME_LOAD ? 'lighter' : 'same';
  return { count: past.length, level, figures };
}

type Pair = (
  read: (s: SavedSession) => number | null | undefined,
) => { now: number; usual: number } | null;

/** Power for a ride with a power meter, speed without one, pace for a run or a swim. */
function effortFigure(sport: string, pair: Pair): UsualFigure[] {
  if (sport === 'CYCLING') {
    // Never one against the other: normalized power is higher than the average.
    const normalized = pair((s) => s.normalizedPower);
    const power = normalized ?? pair((s) => s.avgPower);
    if (power) {
      return [
        {
          labelKey: normalized ? 'ANALYSIS.HERO.TERM_NP' : 'ANALYSIS.METRIC_POWER',
          delta: `${signed(Math.round(power.now) - Math.round(power.usual))} W`,
          usual: `${Math.round(power.usual)} W`,
        },
      ];
    }
  }
  const speed = pair((s) => s.avgSpeed);
  if (!speed) return [];
  if (sport === 'CYCLING') {
    return [
      {
        labelKey: 'ANALYSIS.METRIC_SPEED',
        delta: `${signed((speed.now - speed.usual) * 3.6, 1)} km/h`,
        usual: `${formatFixed(speed.usual * 3.6, 1)} km/h`,
      },
    ];
  }
  const per = sport === 'SWIMMING' ? 100 : 1000;
  const unit = sport === 'SWIMMING' ? '/100m' : '/km';
  return [
    {
      labelKey: 'ANALYSIS.METRIC_PACE',
      delta: `${signed(Math.round(per / speed.now) - Math.round(per / speed.usual))} s${unit}`,
      usual: `${formatPaceValue(per / speed.usual)} ${unit}`,
    },
  ];
}
