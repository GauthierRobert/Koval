import { SavedSession, sessionMovingSeconds } from '../../../services/history.service';
import { CalendarEntry, formatDurationShort } from './calendar.utils';

/** Planned versus done volume of one sport over a set of calendar entries. */
export interface SportTotals {
  sport: string;
  plannedSec: number;
  plannedTss: number;
  /** Meters. */
  plannedDistance: number;
  doneSec: number;
  doneTss: number;
  /** Meters. */
  doneDistance: number;
}

/** Display order of the sports; anything else follows in the order it was met. */
const SPORT_ORDER = ['SWIMMING', 'CYCLING', 'RUNNING', 'BRICK', 'GYM'];

function emptyTotals(sport: string): SportTotals {
  return {
    sport,
    plannedSec: 0,
    plannedTss: 0,
    plannedDistance: 0,
    doneSec: 0,
    doneTss: 0,
    doneDistance: 0,
  };
}

function addDone(t: SportTotals, s: SavedSession): void {
  t.doneSec += sessionMovingSeconds(s) ?? 0;
  t.doneTss += s.tss ?? 0;
  t.doneDistance += s.totalDistance ?? 0;
}

/**
 * Per-sport planned and done volume. Follows the same rules as the period summary: skipped
 * workouts count as neither, a completed workout without a recorded activity counts its plan as
 * done, and club sessions only count once an activity is linked to them.
 */
export function sportTotals(entries: Iterable<CalendarEntry>): SportTotals[] {
  const bySport = new Map<string, SportTotals>();
  const get = (sport: string | undefined | null): SportTotals => {
    const key = sport || 'CYCLING';
    let t = bySport.get(key);
    if (!t) {
      t = emptyTotals(key);
      bySport.set(key, t);
    }
    return t;
  };

  for (const e of entries) {
    if (e.kind === 'scheduled' || e.kind === 'fused') {
      const sw = e.scheduled;
      if (sw.status === 'SKIPPED') continue;
      const planned = get(sw.sportType);
      planned.plannedSec += sw.totalDurationSeconds ?? 0;
      planned.plannedTss += sw.tss ?? 0;
      planned.plannedDistance += sw.estimatedDistance ?? 0;
      if (e.kind === 'fused') {
        addDone(get(e.session.sportType ?? sw.sportType), e.session);
      } else if (sw.status === 'COMPLETED') {
        planned.doneSec += sw.totalDurationSeconds ?? 0;
        planned.doneTss += sw.tss ?? 0;
        planned.doneDistance += sw.estimatedDistance ?? 0;
      }
      continue;
    }
    const session = e.kind === 'standalone' ? e.session : e.linkedSession;
    if (session) addDone(get(session.sportType), session);
  }

  const rank = (sport: string): number => {
    const i = SPORT_ORDER.indexOf(sport);
    return i < 0 ? SPORT_ORDER.length : i;
  };
  return [...bySport.values()].sort((a, b) => rank(a.sport) - rank(b.sport));
}

/** "42.5 km", "1.2 km", or meters for short swims ("1500 m"); "" for nothing. */
export function formatDistance(meters: number | undefined | null, sport?: string): string {
  if (!meters || meters <= 0) return '';
  if (sport === 'SWIMMING' && meters < 10_000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km >= 100 ? Math.round(km) : km.toFixed(1)} km`;
}

/** One "done / planned" pair, already formatted; `planned` is null when nothing was planned. */
export interface TotalPair {
  done: string;
  planned: string | null;
}

export interface SportTotalsRow {
  sport: string;
  /** CSS colour of the sport. */
  color: string;
  time: TotalPair;
  tss: TotalPair;
  distance: TotalPair | null;
  /** TSS and distance on one line, for the compact row's tooltip. */
  detail: string;
}

const SPORT_VARS: Record<string, string> = {
  CYCLING: 'var(--sport-cycling)',
  RUNNING: 'var(--sport-running)',
  SWIMMING: 'var(--sport-swimming)',
  BRICK: 'var(--sport-triathlon)',
};

function pair(done: string, planned: string, plannedRaw: number): TotalPair {
  return { done, planned: plannedRaw > 0 ? planned : null };
}

function pairText(p: TotalPair): string {
  return p.planned ? `${p.done} / ${p.planned}` : p.done;
}

/** Formats per-sport totals for display; distance is left out when neither side has one. */
export function toTotalsRows(list: SportTotals[]): SportTotalsRow[] {
  return list.map((t) => {
    const tss = pair(String(Math.round(t.doneTss)), String(Math.round(t.plannedTss)), t.plannedTss);
    const distance =
      t.doneDistance > 0 || t.plannedDistance > 0
        ? pair(
            formatDistance(t.doneDistance, t.sport) || '0 km',
            formatDistance(t.plannedDistance, t.sport),
            t.plannedDistance,
          )
        : null;
    return {
      sport: t.sport,
      color: SPORT_VARS[t.sport] ?? 'var(--text-muted)',
      time: pair(
        formatDurationShort(t.doneSec) || '0m',
        formatDurationShort(t.plannedSec),
        t.plannedSec,
      ),
      tss,
      distance,
      detail: [`${pairText(tss)} TSS`, ...(distance ? [pairText(distance)] : [])].join(' · '),
    };
  });
}
