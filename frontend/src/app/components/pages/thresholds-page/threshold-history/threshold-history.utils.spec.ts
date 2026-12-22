import { describe, expect, it } from 'vitest';
import { ThresholdHistoryItem } from '../../../../services/threshold-history.service';
import { buildTracks, formatThreshold, signUpNote, stepPath } from './threshold-history.utils';

const item = (type: ThresholdHistoryItem['type'], value: number | null, date: string) =>
  ({ type, value, effectiveFrom: date, source: 'ATHLETE' }) as ThresholdHistoryItem;

describe('threshold history', () => {
  it('formats each threshold with its unit', () => {
    expect(formatThreshold('FTP', 285)).toBe('285 W');
    expect(formatThreshold('THRESHOLD_PACE', 245)).toBe('4:05 /km');
    expect(formatThreshold('CSS', 98)).toBe('1:38 /100 m');
    expect(formatThreshold('LTHR', 168)).toBe('168 bpm');
    expect(formatThreshold('FTP', null)).toBe('—');
  });

  it('keeps the sport thresholds plus heart rate, latest value first in changes', () => {
    const items = [
      item('FTP', 280, '2026-06-01'),
      item('FTP', 250, '2026-01-01'),
      item('CSS', 98, '2026-02-01'),
      item('LTHR', 170, '2026-03-01'),
    ];

    const tracks = buildTracks(items, 'CYCLING');

    expect(tracks.map((t) => t.type)).toEqual(['FTP', 'LTHR']);
    expect(tracks[0].current).toBe('280 W');
    expect(tracks[0].changes.map((c) => c.date)).toEqual(['2026-06-01', '2026-01-01']);
    expect(tracks[0].path).not.toBeNull();
    expect(tracks[1].path).toBeNull();
  });

  it('draws faster paces higher', () => {
    const path = stepPath('THRESHOLD_PACE', [
      item('THRESHOLD_PACE', 260, '2026-01-01'),
      item('THRESHOLD_PACE', 240, '2026-06-01'),
    ]);
    // Starts at the bottom (slower) and steps up to the top (faster).
    expect(path).toBe('M0,28 H100 V2');
  });

  it('says which values were set at sign-up', () => {
    const items = [
      { ...item('FTP', 140, '2026-01-01'), source: 'ONBOARDING' as const },
      item('FTP', 180, '2026-02-01'),
    ];
    expect(buildTracks(items, 'CYCLING')[0].changes.map((c) => c.sourceKey)).toEqual([
      null,
      'THRESHOLDS.SOURCE_ONBOARDING',
    ]);
  });
});

describe('signUpNote', () => {
  const signUp = (type: ThresholdHistoryItem['type'], value: number) => [
    { ...item(type, value, '2026-01-01'), source: 'ONBOARDING' as const },
  ];

  it('marks a typical value picked at sign-up', () => {
    expect(signUpNote(signUp('FTP', 140), 'FTP', 140)).toBe('THRESHOLDS.NOTE_BEGINNER');
    expect(signUpNote(signUp('CSS', 125), 'CSS', 125)).toBe('THRESHOLDS.NOTE_TYPICAL');
  });

  it('stays quiet for a value of the athlete’s own, or one changed since', () => {
    expect(signUpNote(signUp('FTP', 263), 'FTP', 263)).toBeNull();
    expect(signUpNote(signUp('FTP', 140), 'FTP', 150)).toBeNull();
    const since = [...signUp('FTP', 140), item('FTP', 140, '2026-03-01')];
    expect(signUpNote(since, 'FTP', 140)).toBeNull();
    expect(signUpNote([], 'FTP', 140)).toBeNull();
  });
});
