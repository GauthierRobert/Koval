import { SportType, Zone } from '../../../../services/zone';
import { ZoneClassificationService } from '../../../../services/zone-classification.service';
import { MetricKey, SessionSeries } from './series';

/** How a session chart paints its primary lane by zone. */
export interface ZonePaint {
  lane: MetricKey;
  color: (v: number) => string;
  /** Zone label of a lane value: the zone filter is matched against it. */
  label: (v: number) => string;
}

/**
 * Zone colour of the power lane (rides, watts) or the pace lane (runs, s/km), against the
 * athlete's reference (FTP in W, threshold speed in m/s); null when the sport has no such lane.
 */
export function zonePaint(
  zoneCls: ZoneClassificationService,
  sport: SportType,
  zones: Zone[],
  ref: number,
  series: SessionSeries,
): ZonePaint | null {
  const paint = (lane: MetricKey, zoneOf: (v: number) => number): ZonePaint => ({
    lane,
    color: (v) => zoneCls.getZoneColor(zoneOf(v), zones, sport),
    label: (v) => zoneCls.getZoneLabel(zoneOf(v), zones),
  });
  if (sport === 'CYCLING' && series.metrics.power) {
    return paint('power', (w) => zoneCls.classifyZone((w / ref) * 100, zones));
  }
  if (sport === 'RUNNING' && series.metrics.speed) {
    const walk = zoneCls.RUNNING_WALK_THRESHOLD_MS;
    return paint('speed', (pace) => {
      const ms = 1000 / pace;
      return ms < walk ? zoneCls.WALKING_ZONE_INDEX : zoneCls.classifyZone((ms / ref) * 100, zones);
    });
  }
  return null;
}
