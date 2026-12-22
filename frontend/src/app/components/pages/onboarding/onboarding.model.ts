import { Sport } from '../../shared/sport-icon/sport-icon.shapes';

export type OnboardingRole = 'ATHLETE' | 'COACH';
export type ThresholdKey = 'ftp' | 'functionalThresholdPace' | 'criticalSwimSpeed';
export type FitnessLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type OnboardingStep = 'role' | ThresholdKey | 'finish';

/** The three sports, in the order their threshold is asked. */
export const THRESHOLD_KEYS: readonly ThresholdKey[] = [
  'ftp',
  'functionalThresholdPace',
  'criticalSwimSpeed',
];

/** Only the sports the person trains are asked about. */
export function stepsFor(sports: ReadonlySet<ThresholdKey>): OnboardingStep[] {
  return ['role', ...THRESHOLD_KEYS.filter((k) => sports.has(k)), 'finish'];
}

export const FITNESS_LEVELS: readonly FitnessLevel[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];

/** One reference value asked during onboarding: how it is typed, its sane range and presets. */
export interface ThresholdSpec {
  key: ThresholdKey;
  sport: Sport;
  /** Watts are typed as a number, paces as "m:ss". */
  kind: 'power' | 'pace';
  unit: string;
  /** Translation prefix of the step texts, e.g. `ONBOARDING.FTP`. */
  i18n: string;
  min: number;
  max: number;
  /** Typical starting values for someone who has never tested. */
  presets: Record<FitnessLevel, number>;
}

export const THRESHOLD_SPECS: Record<ThresholdKey, ThresholdSpec> = {
  ftp: {
    key: 'ftp',
    sport: 'CYCLING',
    kind: 'power',
    unit: 'W',
    i18n: 'ONBOARDING.FTP',
    min: 50,
    max: 600,
    presets: { BEGINNER: 140, INTERMEDIATE: 200, ADVANCED: 260 },
  },
  functionalThresholdPace: {
    key: 'functionalThresholdPace',
    sport: 'RUNNING',
    kind: 'pace',
    unit: '/km',
    i18n: 'ONBOARDING.RUN',
    min: 150, // 2:30 /km
    max: 720, // 12:00 /km
    presets: { BEGINNER: 375, INTERMEDIATE: 315, ADVANCED: 270 },
  },
  criticalSwimSpeed: {
    key: 'criticalSwimSpeed',
    sport: 'SWIMMING',
    kind: 'pace',
    unit: '/100m',
    i18n: 'ONBOARDING.CSS',
    min: 55, // 0:55 /100m
    max: 240, // 4:00 /100m
    presets: { BEGINNER: 160, INTERMEDIATE: 125, ADVANCED: 100 },
  },
};

export type ThresholdValues = Record<ThresholdKey, number | null>;

export function isInRange(spec: ThresholdSpec, value: number | null): value is number {
  return value != null && Number.isFinite(value) && value >= spec.min && value <= spec.max;
}
