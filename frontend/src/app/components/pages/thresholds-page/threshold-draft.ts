import { User } from '../../../models/user.model';
import { ReferenceValues } from '../../shared/zones-panel/zone-range.utils';

/** Every reference value edited on the thresholds page. Paces are seconds per km (100 m for CSS). */
export const POWER_KEYS = ['ftp', 'weightKg', 'vo2maxPower', 'power3MinW', 'power12MinW'] as const;
export const PACE_KEYS = [
  'functionalThresholdPace',
  'vo2maxPace',
  'pace5k',
  'pace10k',
  'paceHalfMarathon',
  'paceMarathon',
  'criticalSwimSpeed',
] as const;

/** Heart-rate references in bpm. Like paces, an empty one is sent as null and cleared. */
export const HR_KEYS = ['maxHr', 'lthr', 'restingHr'] as const;

export type ThresholdKey =
  (typeof POWER_KEYS)[number] | (typeof PACE_KEYS)[number] | (typeof HR_KEYS)[number];

const ALL_KEYS = [...POWER_KEYS, ...PACE_KEYS, ...HR_KEYS] as ThresholdKey[];

export type ThresholdDraft = Record<ThresholdKey, number | null> & {
  custom: Record<string, number | null>;
};

export function draftFromUser(user: Partial<User> | null): ThresholdDraft {
  const draft = { custom: { ...(user?.customZoneReferenceValues ?? {}) } } as ThresholdDraft;
  for (const key of ALL_KEYS) draft[key] = user?.[key] || null;
  return draft;
}

/** True when the draft differs from what is saved on the user. */
export function isDirty(draft: ThresholdDraft, user: Partial<User> | null): boolean {
  const saved = draftFromUser(user);
  const keys = ALL_KEYS;
  if (keys.some((k) => draft[k] !== saved[k])) return true;
  const ids = new Set([...Object.keys(draft.custom), ...Object.keys(saved.custom)]);
  return [...ids].some((id) => (draft.custom[id] ?? null) !== (saved.custom[id] ?? null));
}

/**
 * The settings payload. The backend replaces every value: one left empty is cleared, whether it is
 * sent as null or left out.
 * Custom references are sent as edited: a cleared one goes as null, which removes it.
 */
export function toSettings(draft: ThresholdDraft): Partial<User> {
  const settings: Record<string, unknown> = {};
  for (const key of POWER_KEYS) settings[key] = draft[key] ?? undefined;
  for (const key of [...PACE_KEYS, ...HR_KEYS]) settings[key] = draft[key];
  const custom = Object.fromEntries(Object.entries(draft.custom).map(([id, v]) => [id, v ?? null]));
  if (Object.keys(custom).length) settings['customZoneReferenceValues'] = custom;
  return settings as Partial<User>;
}

/** The values the zones panel computes ranges from: the draft, custom references included. */
export function zoneValues(draft: ThresholdDraft): ReferenceValues {
  return { ...draft, customZoneReferenceValues: draft.custom };
}

/**
 * Parses a pace typed as "4:05" (also "4.05" or "4'05"). Returns the seconds, `null` for an
 * empty field and `undefined` when the text is not a pace.
 */
export function parsePace(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,2})[:.'](\d{1,2})$/) ?? t.match(/^(\d{1,2})$/);
  if (!m) return undefined;
  const minutes = Number(m[1]);
  const seconds = m[2] === undefined ? 0 : Number(m[2]);
  if (seconds > 59 || minutes * 60 + seconds === 0) return undefined;
  return minutes * 60 + seconds;
}

/** Parses "280" or "70,5": the number, `null` for an empty field, `undefined` for anything else. */
export function parseNumber(text: string): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  return /^\d+([.,]\d*)?$/.test(t) ? Number(t.replace(',', '.')) : undefined;
}

/** Two-parameter critical power from a 3 min and a 12 min all-out effort. */
export function criticalPowerFromTest(
  p3: number | null,
  p12: number | null,
): { cp: number; wPrimeKj: number } | null {
  if (!p3 || !p12 || p3 <= p12) return null;
  const cp = Math.round((4 * p12 - p3) / 3);
  return { cp, wPrimeKj: Math.round(((p3 - cp) * 180) / 100) / 10 };
}
