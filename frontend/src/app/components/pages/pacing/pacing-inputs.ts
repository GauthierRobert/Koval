import { TranslateService } from '@ngx-translate/core';
import { AthleteProfile } from '../../../services/pacing.service';
import { Race } from '../../../services/race.service';
import { GpxCourse } from './gpx-course.util';
import { formatMinSec, HintKey, needsBike, needsRun, needsSwim } from './pacing-page.helpers';

/** Everything the athlete can change about a plan. */
export interface PacingInputs {
  discipline: string;
  profile: AthleteProfile;
  bikeCourse: GpxCourse | null;
  runCourse: GpxCourse | null;
  bikeLoops: number;
  runLoops: number;
  targetPowerPct: number | null;
  targetPacePct: number | null;
}

export function sameInputs(a: PacingInputs, b: PacingInputs): boolean {
  const { profile: profileA, ...restA } = a;
  const { profile: profileB, ...restB } = b;
  return (
    Object.entries(restA).every(([key, value]) => restB[key as keyof typeof restB] === value) &&
    profileKeys({ ...profileA, ...profileB }).every((key) => profileA[key] === profileB[key])
  );
}

const profileKeys = (profile: AthleteProfile) => Object.keys(profile) as (keyof AthleteProfile)[];

interface Limit {
  labelKey: string;
  value: number | null | undefined;
  min: number;
  max: number;
  unit: string;
  pace?: boolean;
  optional?: boolean;
}

/** The numbers this discipline needs, with the range the plan makes sense in. */
function limits(input: PacingInputs): Limit[] {
  const { discipline, profile } = input;
  const bike: Limit[] = [
    { labelKey: 'PACING.FIELD_FTP_LABEL', value: profile.ftp, min: 50, max: 600, unit: 'W' },
    {
      labelKey: 'PACING.FIELD_WEIGHT_LABEL',
      value: profile.weightKg,
      min: 30,
      max: 200,
      unit: 'kg',
    },
    {
      labelKey: 'PACING.FIELD_TARGET_POWER_LABEL',
      value: input.targetPowerPct,
      min: 30,
      max: 120,
      unit: '%',
      optional: true,
    },
  ];
  const run: Limit[] = [
    {
      labelKey: 'PACING.FIELD_THRESHOLD_PACE_LABEL',
      value: profile.thresholdPaceSec,
      min: 120,
      max: 900,
      unit: '/km',
      pace: true,
    },
    {
      labelKey: 'PACING.FIELD_TARGET_PACE_LABEL',
      value: input.targetPacePct,
      min: 80,
      max: 150,
      unit: '%',
      optional: true,
    },
  ];
  const swim: Limit[] = [
    {
      labelKey: 'PACING.FIELD_SWIM_CSS_LABEL',
      value: profile.swimCssSec,
      min: 45,
      max: 300,
      unit: '/100 m',
      pace: true,
    },
    {
      labelKey: 'PACING.FIELD_SWIM_DISTANCE_LABEL',
      value: profile.swimDistanceM,
      min: 100,
      max: 10000,
      unit: 'm',
      optional: true,
    },
    {
      labelKey: 'PACING.FIELD_SWIM_PACE_LABEL',
      value: profile.targetSwimPaceSecPer100m,
      min: 45,
      max: 300,
      unit: '/100 m',
      pace: true,
      optional: true,
    },
  ];
  return [
    ...(needsBike(discipline) ? bike : []),
    ...(needsRun(discipline) ? run : []),
    ...(needsSwim(discipline) ? swim : []),
  ];
}

/** The first number that is missing or impossible, or null when a plan can be made. */
export function inputProblem(input: PacingInputs): HintKey | null {
  for (const limit of limits(input)) {
    const { value, min, max, optional, pace, unit, labelKey } = limit;
    if (value == null ? optional : value >= min && value <= max) continue;
    const show = (n: number) => (pace ? formatMinSec(n)! : String(n));
    return {
      key: value == null ? 'PACING.BLOCKED_VALUE_MISSING' : 'PACING.BLOCKED_VALUE_RANGE',
      params: { field: labelKey, min: show(min), max: show(max), unit },
    };
  }
  return null;
}

export function generateBlockedReason(
  input: PacingInputs & { linkedRace: Race | null },
  translate: TranslateService,
): string | null {
  const { discipline, linkedRace } = input;
  const hasBike = linkedRace ? !!linkedRace.hasBikeGpx : !!input.bikeCourse;
  const hasRun = linkedRace ? !!linkedRace.hasRunGpx : !!input.runCourse;

  const missing: string[] = [];
  if (needsBike(discipline) && !hasBike)
    missing.push(translate.instant('PACING.GPX_INDICATOR_BIKE'));
  if (needsRun(discipline) && !hasRun) missing.push(translate.instant('PACING.GPX_INDICATOR_RUN'));
  if (!missing.length) {
    const problem = inputProblem(input);
    if (!problem) return null;
    const field = translate.instant(String(problem.params?.['field']));
    return translate.instant(problem.key, { ...problem.params, field });
  }
  return translate.instant(
    linkedRace ? 'PACING.BLOCKED_RACE_MISSING_MULTI' : 'PACING.ERROR_UPLOAD_BIKE_RUN',
    { missing: missing.join(' + ') },
  );
}
