import { describe, expect, it } from 'vitest';
import {
  criticalPowerFromTest,
  draftFromUser,
  isDirty,
  parsePace,
  toSettings,
  zoneValues,
} from './threshold-draft';

describe('parsePace', () => {
  it('accepts m:ss and its variants', () => {
    expect(parsePace('4:05')).toBe(245);
    expect(parsePace(' 1.38 ')).toBe(98);
    expect(parsePace("3'5")).toBe(185);
    expect(parsePace('5')).toBe(300);
  });

  it('returns null for an empty field and undefined for nonsense', () => {
    expect(parsePace('')).toBeNull();
    expect(parsePace('4:75')).toBeUndefined();
    expect(parsePace('fast')).toBeUndefined();
    expect(parsePace('0:00')).toBeUndefined();
  });
});

describe('draft', () => {
  const user = { ftp: 280, functionalThresholdPace: 245, customZoneReferenceValues: { a: 50 } };

  it('is clean right after loading and dirty after an edit', () => {
    const draft = draftFromUser(user);
    expect(isDirty(draft, user)).toBe(false);
    expect(isDirty({ ...draft, ftp: 292 }, user)).toBe(true);
    expect(isDirty({ ...draft, custom: { a: 51 } }, user)).toBe(true);
  });

  it('keeps empty powers out of the payload and clears empty paces', () => {
    const settings = toSettings({
      ...draftFromUser(user),
      ftp: null,
      functionalThresholdPace: null,
    });
    expect(settings.ftp).toBeUndefined();
    expect(settings.functionalThresholdPace).toBeNull();
    expect(settings.customZoneReferenceValues).toEqual({ a: 50 });
  });

  it('edits heart-rate references and clears an emptied one', () => {
    const hrUser = { ...user, lthr: 170, maxHr: 190 };
    const draft = draftFromUser(hrUser);
    expect(draft.lthr).toBe(170);
    expect(draft.restingHr).toBeNull();
    expect(isDirty({ ...draft, restingHr: 48 }, hrUser)).toBe(true);
    const settings = toSettings({ ...draft, maxHr: null, restingHr: 48 });
    expect(settings.lthr).toBe(170);
    expect(settings.maxHr).toBeNull();
    expect(settings.restingHr).toBe(48);
  });

  it('sends a cleared custom reference as null so the backend removes it', () => {
    const settings = toSettings({ ...draftFromUser(user), custom: { a: null, b: 300 } });
    expect(settings.customZoneReferenceValues).toEqual({ a: null, b: 300 });
  });

  it('exposes the custom references to the zones panel under their saved name', () => {
    const values = zoneValues({ ...draftFromUser(user), custom: { a: 61 } });
    expect(values.customZoneReferenceValues).toEqual({ a: 61 });
    expect(values.ftp).toBe(280);
  });
});

describe('criticalPowerFromTest', () => {
  it('derives CP and W′ from the 3 and 12 min powers', () => {
    expect(criticalPowerFromTest(402, 316)).toEqual({ cp: 287, wPrimeKj: 20.7 });
  });

  it('refuses a 3 min power that is not above the 12 min one', () => {
    expect(criticalPowerFromTest(300, 316)).toBeNull();
    expect(criticalPowerFromTest(null, 316)).toBeNull();
  });
});
