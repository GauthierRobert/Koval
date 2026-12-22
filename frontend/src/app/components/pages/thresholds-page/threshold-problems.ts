import { User } from '../../../models/user.model';
import { formatPace } from '../../shared/format/format.utils';
import { SportType } from '../../../services/zone';
import { draftFromUser, PACE_KEYS, ThresholdDraft, ThresholdKey } from './threshold-draft';

/** What is wrong with one value: a translation key and its parameters. */
export interface ThresholdProblem {
  key: string;
  params?: Record<string, string | number>;
}

/** Problems by threshold key, or `custom:<zone system id>` for a custom zone reference. */
export type ThresholdProblems = Partial<
  Record<ThresholdKey | `custom:${string}`, ThresholdProblem>
>;

interface Limits {
  min: number;
  max: number;
  unit: string;
}

/** Values no athlete is outside of. Watts, kg and bpm; paces in seconds per km (100 m for CSS). */
const LIMITS: Record<ThresholdKey, Limits> = {
  ftp: { min: 50, max: 600, unit: 'W' },
  weightKg: { min: 30, max: 200, unit: 'kg' },
  vo2maxPower: { min: 50, max: 800, unit: 'W' },
  power3MinW: { min: 50, max: 900, unit: 'W' },
  power12MinW: { min: 50, max: 700, unit: 'W' },
  functionalThresholdPace: { min: 150, max: 720, unit: '/km' },
  vo2maxPace: { min: 120, max: 720, unit: '/km' },
  pace5k: { min: 140, max: 900, unit: '/km' },
  pace10k: { min: 145, max: 900, unit: '/km' },
  paceHalfMarathon: { min: 150, max: 900, unit: '/km' },
  paceMarathon: { min: 155, max: 900, unit: '/km' },
  criticalSwimSpeed: { min: 50, max: 300, unit: '/100 m' },
  lthr: { min: 80, max: 230, unit: 'bpm' },
  maxHr: { min: 100, max: 250, unit: 'bpm' },
  restingHr: { min: 25, max: 120, unit: 'bpm' },
};

const PACES: ReadonlySet<string> = new Set(PACE_KEYS);

/** Where each value is typed, in reading order: the first wrong one is focused on save. */
export const THRESHOLD_FIELDS: { key: ThresholdKey; id: string; sport: SportType | null }[] = [
  { key: 'ftp', id: 'ref-ftp', sport: 'CYCLING' },
  { key: 'weightKg', id: 'ref-weight', sport: 'CYCLING' },
  { key: 'vo2maxPower', id: 'ref-vo2max-power', sport: 'CYCLING' },
  { key: 'power3MinW', id: 'ref-p3min', sport: 'CYCLING' },
  { key: 'power12MinW', id: 'ref-p12min', sport: 'CYCLING' },
  { key: 'functionalThresholdPace', id: 'ref-threshold-pace', sport: 'RUNNING' },
  { key: 'vo2maxPace', id: 'ref-vo2max-pace', sport: 'RUNNING' },
  { key: 'pace5k', id: 'ref-pace5k', sport: 'RUNNING' },
  { key: 'pace10k', id: 'ref-pace10k', sport: 'RUNNING' },
  { key: 'paceHalfMarathon', id: 'ref-paceHalfMarathon', sport: 'RUNNING' },
  { key: 'paceMarathon', id: 'ref-paceMarathon', sport: 'RUNNING' },
  { key: 'criticalSwimSpeed', id: 'ref-css', sport: 'SWIMMING' },
  { key: 'lthr', id: 'ref-lthr', sport: null },
  { key: 'maxHr', id: 'ref-max-hr', sport: null },
  { key: 'restingHr', id: 'ref-resting-hr', sport: null },
];

/** A value typed as something else than a number (or a pace) reaches the draft as `NaN`. */
export function formatProblem(value: number | null, pace: boolean): ThresholdProblem | null {
  if (value === null || !Number.isNaN(value)) return null;
  return { key: pace ? 'THRESHOLDS.PACE_INVALID' : 'THRESHOLDS.NUMBER_INVALID' };
}

export function rangeProblem(
  value: number | null,
  limits: Limits,
  pace: boolean,
): ThresholdProblem | null {
  if (value === null || (value >= limits.min && value <= limits.max)) return null;
  const show = (v: number) => (pace ? formatPace(v) : v);
  return {
    key: 'THRESHOLDS.OUT_OF_RANGE',
    params: { min: show(limits.min), max: show(limits.max), unit: limits.unit },
  };
}

/**
 * What stops the draft from being saved. Only values the athlete changed are judged, so a value
 * already on the profile never blocks another one; heart rates follow the backend's order rules
 * (resting < threshold ≤ max).
 */
export function thresholdProblems(
  draft: ThresholdDraft,
  user: Partial<User> | null,
  customPaces: ReadonlySet<string> = new Set(),
): ThresholdProblems {
  const saved = draftFromUser(user);
  const out: ThresholdProblems = {};
  for (const key of Object.keys(LIMITS) as ThresholdKey[]) {
    if (Object.is(draft[key], saved[key])) continue;
    const pace = PACES.has(key);
    const problem = formatProblem(draft[key], pace) ?? rangeProblem(draft[key], LIMITS[key], pace);
    if (problem) out[key] = problem;
  }
  for (const [id, value] of Object.entries(draft.custom)) {
    if (value === (saved.custom[id] ?? null)) continue;
    const pace = customPaces.has(id);
    const problem =
      formatProblem(value, pace) ??
      rangeProblem(value, { min: pace ? 30 : 1, max: pace ? 3599 : 9999, unit: '' }, pace);
    if (problem) out[`custom:${id}`] = problem;
  }

  const { lthr, maxHr, restingHr, power3MinW, power12MinW } = draft;
  if (lthr && maxHr && lthr > maxHr) {
    out.lthr ??= { key: 'THRESHOLDS.LTHR_ABOVE_MAX', params: { max: maxHr } };
  }
  const ceiling = lthr || maxHr;
  if (restingHr && ceiling && restingHr >= ceiling) {
    out.restingHr ??= { key: 'THRESHOLDS.RESTING_TOO_HIGH', params: { max: ceiling } };
  }
  if (power3MinW && power12MinW && power3MinW <= power12MinW) {
    out.power3MinW ??= { key: 'THRESHOLDS.CP_TEST_INVALID' };
  }
  return out;
}

/** The draft with every wrong value put back to the saved one: what zones can be computed from. */
export function usableDraft(
  draft: ThresholdDraft,
  user: Partial<User> | null,
  problems: ThresholdProblems,
): ThresholdDraft {
  const saved = draftFromUser(user);
  const out: ThresholdDraft = { ...draft, custom: { ...draft.custom } };
  for (const key of Object.keys(problems)) {
    if (key.startsWith('custom:')) {
      const id = key.slice('custom:'.length);
      out.custom[id] = saved.custom[id] ?? null;
    } else out[key as ThresholdKey] = saved[key as ThresholdKey];
  }
  return out;
}
