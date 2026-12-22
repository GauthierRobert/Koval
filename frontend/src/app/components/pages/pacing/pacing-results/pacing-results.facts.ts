import {
  AthleteProfile,
  PacingPlanResponse,
  PacingSegment,
} from '../../../../services/pacing.service';
import { InputFact } from './pacing-results-header/pacing-results-header.component';
import { elevationGain, formatKm } from './pacing-results.format';
import { uiLocale } from '../../../../utils/locale.util';
import { formatPace } from '../pacing-terrain-sections';

/** Race name when the plan comes from a race, else the course file name without its extension. */
export function planTitle(raceTitle: string | null, fileNames: string[]): string {
  if (raceTitle) return raceTitle;
  const first = fileNames.find((n) => !!n);
  return first
    ? first
        .replace(/\.gpx$/i, '')
        .replace(/[_]+/g, ' ')
        .trim()
    : '';
}

export function courseMeta(
  segments: PacingSegment[],
  tab: string,
  bikeLoops: number,
  runLoops: number,
  fileNames: string[],
  title: string,
): InputFact[] {
  const meta: InputFact[] = [];
  if (segments.length) {
    const total = segments[segments.length - 1].endDistance;
    meta.push({ key: 'PACING.RESULTS.META_DISTANCE', params: { km: formatKm(total) } });
    const last = segments[segments.length - 1];
    const elevations = [
      ...segments.map((s) => s.elevation),
      last.elevation + (last.gradient / 100) * (last.endDistance - last.startDistance),
    ];
    meta.push({
      key: 'PACING.RESULTS.META_CLIMB',
      params: { m: elevationGain(elevations).toLocaleString(uiLocale()) },
    });
  }
  const loops = tab === 'RUN' ? runLoops : bikeLoops;
  if (tab !== 'SWIM' && loops > 1)
    meta.push({ key: 'PACING.RESULTS.META_LOOPS', params: { count: loops } });
  // The title is already the first file's name when the plan has no race.
  const files = fileNames.filter((n) => !!n && planTitle(null, [n]) !== title);
  if (files.length)
    meta.push({ key: 'PACING.RESULTS.META_FILE', params: { name: files.join(', ') } });
  return meta;
}

/** The inputs the plan was built from, as short sentences. */
export function inputFacts(
  discipline: string,
  profile: AthleteProfile,
  plan: PacingPlanResponse,
  targetPowerPct: number | null,
  targetPacePct: number | null,
): InputFact[] {
  const facts: InputFact[] = [];
  const bike = discipline === 'BIKE' || discipline === 'TRIATHLON';
  const run = discipline === 'RUN' || discipline === 'TRIATHLON';
  const swim = discipline === 'SWIM' || discipline === 'TRIATHLON';

  if (bike) {
    if (profile.ftp) {
      facts.push(
        profile.weightKg
          ? {
              key: 'PACING.RESULTS.FACT_FTP_WEIGHT',
              params: { ftp: profile.ftp, kg: profile.weightKg },
            }
          : { key: 'PACING.RESULTS.FACT_FTP', params: { ftp: profile.ftp } },
      );
    }
    facts.push({ key: `PACING.RESULTS.FACT_BIKE_${profile.bikeType ?? 'ROAD_AERO'}` });
    const watts = plan.bikeSummary?.computedTarget ?? profile.targetPowerWatts;
    if (targetPowerPct && profile.ftp) {
      facts.push({
        key: 'PACING.RESULTS.FACT_TARGET_POWER_SET',
        params: { watts: Math.round((profile.ftp * targetPowerPct) / 100), pct: targetPowerPct },
      });
    } else if (watts) {
      facts.push({
        key: 'PACING.RESULTS.FACT_TARGET_POWER_AUTO',
        params: { watts, pct: profile.ftp ? Math.round((watts / profile.ftp) * 100) : '–' },
      });
    }
  }
  if (run && profile.thresholdPaceSec) {
    facts.push({
      key: 'PACING.RESULTS.FACT_THRESHOLD_PACE',
      params: { pace: formatPace(profile.thresholdPaceSec) },
    });
    if (targetPacePct) {
      facts.push({
        key: 'PACING.RESULTS.FACT_TARGET_PACE_SET',
        params: {
          pace: formatPace((profile.thresholdPaceSec * targetPacePct) / 100),
          pct: targetPacePct,
        },
      });
    } else if (plan.runSummary?.computedTarget) {
      facts.push({
        key: 'PACING.RESULTS.FACT_TARGET_PACE_AUTO',
        params: { pace: formatPace(plan.runSummary.computedTarget) },
      });
    }
  }
  if (swim && profile.swimCssSec) {
    facts.push({
      key: 'PACING.RESULTS.FACT_SWIM_CSS',
      params: { pace: formatPace(profile.swimCssSec) },
    });
  }
  if ((bike || run) && profile.fatigueResistance != null) {
    facts.push({
      key: 'PACING.RESULTS.FACT_FATIGUE_RESISTANCE',
      params: { pct: Math.round(profile.fatigueResistance * 100) },
    });
  }
  if (bike && profile.windSpeedKmh) {
    const kmh = Math.round(profile.windSpeedKmh);
    facts.push(
      profile.windDirectionDeg != null
        ? {
            key: 'PACING.RESULTS.FACT_WIND_FROM',
            params: { kmh, deg: Math.round(profile.windDirectionDeg) },
          }
        : { key: 'PACING.RESULTS.FACT_WIND', params: { kmh } },
    );
  }
  facts.push({ key: `PACING.RESULTS.FACT_NUTRITION_${profile.nutritionPreference ?? 'MIXED'}` });
  return facts;
}
