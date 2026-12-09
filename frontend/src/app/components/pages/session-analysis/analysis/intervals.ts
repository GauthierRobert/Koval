import { ZoneBlock } from '../../../../services/zone';
import { BlockSummary } from '../../../../services/workout-execution.service';
import { lowerBound } from './series';

/** One row of the intervals list — a lap / planned block, or an auto-detected zone segment. */
export interface IntervalRow {
  key: string;
  index: number;
  label: string;
  /** WARMUP / INTERVAL / STEADY / RAMP / FREE / COOLDOWN / REST, or ZONE for auto segments. */
  type: string;
  startIdx: number;
  endIdx: number;
  startSec: number;
  durationSec: number;
  distanceM: number;
  power: number | null;
  targetPower: number | null;
  hr: number | null;
  cadence: number | null;
  /** m/s */
  speed: number | null;
  zoneLabel: string | null;
  zoneColor: string | null;
}

type ZonedBlock = BlockSummary & { zoneLabel?: string; zoneColor?: string };

/**
 * Planned blocks / laps laid end to end from the start of the session, mapped onto record
 * indexes so each row can be highlighted on the timeline.
 */
export function intervalsFromBlocks(blocks: ZonedBlock[], t: Float64Array): IntervalRow[] {
  let start = 0;
  return blocks.map((b, i) => {
    const startSec = start;
    start += b.durationSeconds;
    const [startIdx, endIdx] = indexRange(t, startSec, start);
    const speed =
      b.distanceMeters && b.durationSeconds > 0 ? b.distanceMeters / b.durationSeconds : null;
    return {
      key: `b${i}`,
      index: i + 1,
      label: b.label,
      type: (b.type || 'INTERVAL').toUpperCase(),
      startIdx,
      endIdx,
      startSec,
      durationSec: b.durationSeconds,
      distanceM: b.distanceMeters ?? 0,
      power: b.actualPower > 0 ? Math.round(b.actualPower) : null,
      targetPower: b.targetPower > 0 ? Math.round(b.targetPower) : null,
      hr: b.actualHR > 0 ? Math.round(b.actualHR) : null,
      cadence: b.actualCadence > 0 ? Math.round(b.actualCadence) : null,
      speed,
      zoneLabel: b.zoneLabel ?? null,
      zoneColor: b.zoneColor ?? null,
    };
  });
}

/** Auto-detected segments of steady zone (zone interpolation) as interval rows. */
export function intervalsFromZoneBlocks(blocks: ZoneBlock[], t: Float64Array): IntervalRow[] {
  return blocks.map((b, i) => ({
    key: `z${i}`,
    index: i + 1,
    label: b.zoneDescription || b.zoneLabel,
    type: 'ZONE',
    startIdx: b.startIndex,
    endIdx: b.endIndex,
    startSec: t[b.startIndex] ?? 0,
    durationSec: b.durationSeconds,
    distanceM: b.distanceMeters,
    power: b.avgPower > 0 ? Math.round(b.avgPower) : null,
    targetPower: null,
    hr: b.avgHR > 0 ? Math.round(b.avgHR) : null,
    cadence: b.avgCadence > 0 ? Math.round(b.avgCadence) : null,
    // ZoneBlock.avgSpeed is km/h; rows carry m/s.
    speed: b.avgSpeed > 0 ? b.avgSpeed / 3.6 : null,
    zoneLabel: b.zoneLabel,
    zoneColor: b.color,
  }));
}

/** Record index range covering elapsed seconds [from, to). */
export function indexRange(t: Float64Array, from: number, to: number): [number, number] {
  if (!t.length) return [0, 0];
  const a = Math.min(t.length - 1, lowerBound(t, from));
  const b = Math.max(a, Math.min(t.length - 1, lowerBound(t, to) - 1));
  return [a, b];
}
