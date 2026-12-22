import { describe, expect, it } from 'vitest';
import { ClubExtendedStats } from '../../../../../../../services/club.service';
import { attendanceCards, weekCards } from './trend-cards';

const stats = {
  totalDurationHours: 10,
  totalSessions: 8,
  totalTss: 400,
  avgTssPerMember: 40,
  attendanceRate: 0.52,
  signUpRate: 0.84,
  totalSignUps: 49,
  totalAttended: 37,
  weeklyTrends: [
    { weekLabel: '24 Nov - 30 Nov', totalHours: 20, sessionCount: 16, attendanceRate: 0.5 },
    { weekLabel: '01 Dec - 07 Dec', totalHours: 10, sessionCount: 8, attendanceRate: 0 },
  ],
} as unknown as ClubExtendedStats;

describe('club trend cards', () => {
  it('gives the running week, measured against the best of the four weeks', () => {
    const [time, sessions, tss] = weekCards(stats);
    expect(time.bars.map((b) => b.height)).toEqual([100, 50]);
    expect(sessions.value).toBe('8');
    expect(tss.note?.params['value']).toBe('40');
    expect(sessions.ofLastWeek).toBe(true);
  });

  it('gives attendance over the four weeks: no session yet this week is not 0%', () => {
    const [signUps, attendance] = attendanceCards(stats);
    expect(signUps.value).toMatch(/^84\s?%$/);
    expect(attendance.value).toMatch(/^52\s?%$/);
    expect(attendance.note?.params).toEqual({ attended: 37, signedUp: 49 });
    expect(attendance.bars.map((b) => b.height)).toEqual([50, 2]);
  });

  it('leaves sign-ups out when the server does not count them', () => {
    expect(attendanceCards({ ...stats, signUpRate: undefined })).toHaveLength(1);
  });
});
