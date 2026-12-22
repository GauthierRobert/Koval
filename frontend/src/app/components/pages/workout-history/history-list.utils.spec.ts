import { describe, expect, it } from 'vitest';
import { SavedSession } from '../../../services/history.service';
import {
  formatDistanceKm,
  formatShortDuration,
  linkPatches,
  localDayKey,
  pendingActionFor,
  sessionTss,
} from './history-list.utils';

const session = (over: Partial<SavedSession> = {}): SavedSession =>
  ({
    id: 's1',
    title: 'Ride',
    date: new Date(2026, 11, 2, 9, 0),
    totalDuration: 3600,
    avgPower: 200,
    sportType: 'CYCLING',
    ...over,
  }) as SavedSession;

describe('history list utils', () => {
  it('formats short durations', () => {
    expect(formatShortDuration(2440)).toBe('40m');
    expect(formatShortDuration(4200)).toBe('1h 10m');
    expect(formatShortDuration(3900)).toBe('1h 05m');
    expect(formatShortDuration(7200)).toBe('2h 00m');
    expect(formatShortDuration(null)).toBe('0m');
  });

  it('formats distances in km and hides missing ones', () => {
    expect(formatDistanceKm(8364)).toBe('8.4 km');
    expect(formatDistanceKm(152_400)).toBe('152 km');
    expect(formatDistanceKm(0)).toBeNull();
  });

  it('shows only the backend-computed TSS, never a client estimate', () => {
    expect(sessionTss(session({ tss: 49.6 }))).toBe(50);
    expect(sessionTss(session({ tss: 72, tssSource: 'HEART_RATE' }))).toBe(72);
    expect(sessionTss(session())).toBeNull();
  });

  it('asks to classify race days before suggesting a planned workout', () => {
    const races = new Set([localDayKey(new Date(2026, 11, 2))]);
    const suggested = session({ suggestedScheduledWorkoutId: 'w1' });
    expect(pendingActionFor(suggested, races)).toBe('race');
    expect(pendingActionFor({ ...suggested, raceRole: 'RACE' }, races)).toBe('link');
    expect(pendingActionFor(suggested, new Set())).toBe('link');
    expect(pendingActionFor({ ...suggested, unplanned: true }, new Set())).toBeNull();
    expect(pendingActionFor({ ...suggested, scheduledWorkoutId: 'w1' }, new Set())).toBeNull();
  });

  it('builds link patches', () => {
    expect(linkPatches('a', { groupId: 'g', memberIds: ['a', 'b'], removedIds: ['c'] })).toEqual([
      { id: 'a', groupId: 'g' },
      { id: 'b', groupId: 'g' },
      { id: 'c', groupId: null },
    ]);
    expect(linkPatches('a', { groupId: 'g', memberIds: [], removedIds: ['b'] })).toEqual([
      { id: 'a', groupId: null },
      { id: 'b', groupId: null },
    ]);
  });
});
