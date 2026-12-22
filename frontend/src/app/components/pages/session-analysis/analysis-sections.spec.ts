import { beforeEach, describe, expect, it } from 'vitest';
import {
  analysisSections,
  OPEN_AT_FIRST,
  readOpenSections,
  saveOpenSections,
} from './analysis-sections';

describe('analysis sections', () => {
  beforeEach(() => localStorage.clear());

  it('lists only the sections with something to show, in page order', () => {
    const ids = analysisSections({
      records: 10,
      laps: 0,
      autoSegments: 3,
      power: false,
      endurance: true,
      climbs: 2,
    }).map((s) => [s.id, s.count]);
    expect(ids).toEqual([
      ['overview', null],
      ['intervals', null],
      ['endurance', null],
      ['terrain', 2],
    ]);
  });

  it('opens on what every activity is read for: intensity and laps', () => {
    expect(OPEN_AT_FIRST).toEqual(['overview', 'intervals']);
  });

  it('remembers which sections were left open, even none', () => {
    expect(readOpenSections()).toBeNull();
    saveOpenSections(new Set(['power', 'overview']));
    expect([...readOpenSections()!]).toEqual(['overview', 'power']);
    saveOpenSections(new Set());
    expect(readOpenSections()?.size).toBe(0);
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem('koval.analysis.openSections', '["overview","gone"]');
    expect([...readOpenSections()!]).toEqual(['overview']);
    localStorage.setItem('koval.analysis.openSections', '{oops');
    expect(readOpenSections()).toBeNull();
  });
});
