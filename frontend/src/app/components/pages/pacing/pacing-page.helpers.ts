import { TranslateService } from '@ngx-translate/core';
import { Race } from '../../../services/race.service';
import {
  AthleteProfile,
  PacingContext,
  PacingPlanResponse,
  PacingSegment,
  RouteCoordinate,
} from '../../../services/pacing.service';
import { GpxCourse } from './gpx-course.util';
import { formatFixed } from '../../shared/format/format.utils';

export function needsSwim(discipline: string): boolean {
  return discipline === 'SWIM' || discipline === 'TRIATHLON';
}

export function needsBike(discipline: string): boolean {
  return discipline === 'BIKE' || discipline === 'TRIATHLON';
}

export function needsRun(discipline: string): boolean {
  return discipline === 'RUN' || discipline === 'TRIATHLON';
}

/** "m:ss" from seconds, or null when there is nothing to show. */
export function formatMinSec(seconds: number | null | undefined): string | null {
  if (!seconds || seconds <= 0) return null;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function targetPowerWatts(ftp: number | undefined, pct: number | null): number | null {
  return pct && ftp ? Math.round((ftp * pct) / 100) : null;
}

export function targetPaceSec(thresholdSec: number | undefined, pct: number | null): number | null {
  return pct && thresholdSec ? Math.round((thresholdSec * pct) / 100) : null;
}

/** Profile sent to the engine: absolute targets recomputed from the % inputs. */
export function withTargets(
  profile: AthleteProfile,
  powerPct: number | null,
  pacePct: number | null,
): AthleteProfile {
  return {
    ...profile,
    targetPowerWatts: targetPowerWatts(profile.ftp, powerPct) ?? undefined,
    targetPaceSecPerKm: targetPaceSec(profile.thresholdPaceSec, pacePct) ?? undefined,
  };
}

/** A translation key with its parameters. */
export interface HintKey {
  key: string;
  params?: Record<string, string | number>;
}

/** Explains where the fatigue-resistance default comes from. */
export function fatigueResistanceHint(context: PacingContext | null): HintKey {
  if (context?.fatigueResistanceSource === 'FRI' && context.fri != null) {
    return {
      key: 'PACING.HINT_FATIGUE_FROM_FRI',
      params: { fri: formatFixed(context.fri, 2) },
    };
  }
  return { key: 'PACING.HINT_FATIGUE_DEFAULT' };
}

/** Explains the race-day wind default. */
export function windHint(context: PacingContext | null): HintKey {
  if (context?.windSource === 'FORECAST' && context.windSpeedKmh != null) {
    return { key: 'PACING.HINT_WIND_FORECAST', params: { kmh: Math.round(context.windSpeedKmh) } };
  }
  if (context?.windSource === 'UNAVAILABLE') return { key: 'PACING.HINT_WIND_UNAVAILABLE' };
  return { key: 'PACING.HINT_WIND_CALM' };
}

/** Explains the race-day wind direction default. */
export function windDirectionHint(context: PacingContext | null): HintKey {
  if (context?.windSource === 'FORECAST' && context.windDirectionDeg != null) {
    return {
      key: 'PACING.HINT_WIND_DIRECTION_FORECAST',
      params: { deg: Math.round(context.windDirectionDeg) },
    };
  }
  return { key: 'PACING.HINT_WIND_DIRECTION_ANY' };
}

/**
 * Applies the context defaults to the form profile without overriding what the athlete typed:
 * each value is only filled while the field is still empty.
 */
export function applyContextDefaults(
  profile: AthleteProfile,
  context: PacingContext,
): AthleteProfile {
  const next = { ...profile };
  if (next.fatigueResistance == null) next.fatigueResistance = context.fatigueResistance;
  if (
    next.windSpeedKmh == null &&
    context.windSource === 'FORECAST' &&
    context.windSpeedKmh != null
  )
    next.windSpeedKmh = Math.round(context.windSpeedKmh);
  if (
    next.windDirectionDeg == null &&
    context.windSource === 'FORECAST' &&
    context.windDirectionDeg != null
  )
    next.windDirectionDeg = Math.round(context.windDirectionDeg) % 360;
  return next;
}

export interface GenerateBlockedInput {
  discipline: string;
  linkedRace: Race | null;
  bikeCourse: GpxCourse | null;
  runCourse: GpxCourse | null;
}

export function generateBlockedReason(
  input: GenerateBlockedInput,
  translate: TranslateService,
): string | null {
  const { discipline, linkedRace } = input;
  const hasBike = linkedRace ? !!linkedRace.hasBikeGpx : !!input.bikeCourse;
  const hasRun = linkedRace ? !!linkedRace.hasRunGpx : !!input.runCourse;

  const missing: string[] = [];
  if (needsBike(discipline) && !hasBike)
    missing.push(translate.instant('PACING.GPX_INDICATOR_BIKE'));
  if (needsRun(discipline) && !hasRun) missing.push(translate.instant('PACING.GPX_INDICATOR_RUN'));
  if (!missing.length) return null;
  return translate.instant(
    linkedRace ? 'PACING.BLOCKED_RACE_MISSING_MULTI' : 'PACING.ERROR_UPLOAD_BIKE_RUN',
    { missing: missing.join(' + ') },
  );
}

export function disciplineFromRaceSport(sport: string | undefined): string | null {
  switch (sport) {
    case 'TRIATHLON':
      return 'TRIATHLON';
    case 'CYCLING':
      return 'BIKE';
    case 'RUNNING':
      return 'RUN';
    case 'SWIMMING':
      return 'SWIM';
    default:
      return null;
  }
}

export function availableTabsForPlan(plan: PacingPlanResponse): string[] {
  const tabs: string[] = [];
  if (plan.swimSummary) tabs.push('SWIM');
  if (plan.bikeSegments?.length) tabs.push('BIKE');
  if (plan.runSegments?.length) tabs.push('RUN');
  return tabs;
}

export function activeSegments(plan: PacingPlanResponse, activeTab: string): PacingSegment[] {
  if (activeTab === 'BIKE' && plan.bikeSegments?.length) return plan.bikeSegments;
  if (activeTab === 'RUN' && plan.runSegments?.length) return plan.runSegments;
  return plan.bikeSegments || plan.runSegments || [];
}

export function activeRouteCoordinates(
  plan: PacingPlanResponse,
  activeTab: string,
): RouteCoordinate[] | null {
  if (activeTab === 'RUN' && plan.runRouteCoordinates?.length) return plan.runRouteCoordinates;
  if (plan.bikeRouteCoordinates?.length) return plan.bikeRouteCoordinates;
  return plan.runRouteCoordinates;
}
