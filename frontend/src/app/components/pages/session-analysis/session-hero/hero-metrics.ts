import { SavedSession } from '../../../../services/history.service';
import { formatPaceValue } from '../analysis/series';
import { SessionOverview } from '../analysis/overview';
import { formatFixed } from '../../../shared/format/format.utils';

/** A secondary figure in the hero's detail grid. */
export interface HeroMetric {
  labelKey: string;
  value: string;
  unit?: string;
}

/** Average speed (rides, km/h) or pace (runs /km, swims /100 m). */
export function heroSpeed(speedMs: number, sport: string): { value: string; unit: string } | null {
  if (!speedMs || speedMs <= 0) return null;
  if (sport === 'CYCLING') return { value: formatFixed(speedMs * 3.6, 1), unit: 'km/h' };
  if (sport === 'SWIMMING') return { value: formatPaceValue(100 / speedMs), unit: '/100m' };
  return { value: formatPaceValue(1000 / speedMs), unit: '/km' };
}

/** Secondary metrics, in reading order, skipping what the session did not record. */
export function heroMetrics(s: SavedSession, o: SessionOverview | null): HeroMetric[] {
  const out: HeroMetric[] = [];
  const cycling = s.sportType === 'CYCLING';
  const push = (labelKey: string, value: number | string | null | undefined, unit?: string) => {
    if (value == null || value === 0 || value === '') return;
    out.push({ labelKey, value: String(value), unit });
  };
  if (cycling) {
    push('ANALYSIS.HERO.AVG_POWER', s.avgPower > 0 ? Math.round(s.avgPower) : null, 'W');
    push('ANALYSIS.HERO.NP', s.normalizedPower ? Math.round(s.normalizedPower) : null, 'W');
    push('ANALYSIS.HERO.MAX_POWER', o?.hasPower ? o.maxPower : null, 'W');
    push('ANALYSIS.HERO.WORK', o && o.workKj > 0 ? o.workKj : null, 'kJ');
  }
  push('ANALYSIS.HERO.AVG_HR', s.avgHR > 0 ? Math.round(s.avgHR) : null, 'bpm');
  push('ANALYSIS.HERO.MAX_HR', o?.hasHR ? o.maxHR : null, 'bpm');
  if (s.sportType !== 'SWIMMING') {
    push(
      'ANALYSIS.HERO.AVG_CADENCE',
      s.avgCadence > 0 ? Math.round(s.avgCadence) : null,
      s.sportType === 'RUNNING' ? 'spm' : 'rpm',
    );
  }
  push(
    'ANALYSIS.HERO.ELEVATION',
    o?.hasElevation && o.elevationGainMeters > 0 ? o.elevationGainMeters : null,
    'm',
  );
  if (cycling && o && o.maxSpeed > 0)
    push('ANALYSIS.HERO.MAX_SPEED', formatFixed(o.maxSpeed * 3.6, 1), 'km/h');
  return out;
}
