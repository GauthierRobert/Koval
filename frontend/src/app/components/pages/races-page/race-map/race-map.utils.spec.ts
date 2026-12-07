import { describe, expect, it } from 'vitest';
import {
  clusterPoints,
  clusterRadius,
  compactCount,
  DOT_RADIUS,
  escapeHtml,
  mapSport,
  sportSegments,
} from './race-map.utils';

const ids = (clusters: { items: string[] }[]) => clusters.map((c) => [...c.items].sort());

describe('clusterPoints', () => {
  it('keeps dots apart while they do not overlap', () => {
    const far = 2 * DOT_RADIUS + 3;
    const clusters = clusterPoints([
      { item: 'a', x: 0, y: 0 },
      { item: 'b', x: far, y: 0 },
      { item: 'c', x: 0, y: far },
    ]);
    expect(clusters).toHaveLength(3);
  });

  it('merges dots that overlap and averages their position', () => {
    const clusters = clusterPoints([
      { item: 'a', x: 10, y: 10 },
      { item: 'b', x: 14, y: 12 },
      { item: 'c', x: 300, y: 300 },
    ]);
    expect(ids(clusters)).toEqual([['a', 'b'], ['c']]);
    const group = clusters.find((c) => c.items.length === 2)!;
    expect(group.x).toBe(12);
    expect(group.y).toBe(11);
  });

  it('does not split close dots across an arbitrary grid line', () => {
    // 59 and 61 sat in different cells of the old 60 px grid.
    const clusters = clusterPoints([
      { item: 'a', x: 59, y: 59 },
      { item: 'b', x: 61, y: 61 },
    ]);
    expect(clusters).toHaveLength(1);
  });

  it('keeps merging until no two markers overlap', () => {
    const points = Array.from({ length: 40 }, (_, i) => ({
      item: `p${i}`,
      x: (i % 8) * 4,
      y: Math.floor(i / 8) * 4,
    }));
    const clusters = clusterPoints(points);
    expect(clusters.flatMap((c) => c.items)).toHaveLength(40);
    for (const a of clusters) {
      for (const b of clusters) {
        if (a === b) continue;
        const reach = clusterRadius(a.items.length) + clusterRadius(b.items.length);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(reach);
      }
    }
  });

  it('handles negative pixel coordinates', () => {
    expect(
      clusterPoints([
        { item: 'a', x: -2, y: -2 },
        { item: 'b', x: 2, y: 2 },
      ]),
    ).toHaveLength(1);
  });
});

describe('clusterRadius', () => {
  it('grows with the count', () => {
    expect(clusterRadius(1)).toBe(DOT_RADIUS);
    expect(clusterRadius(3)).toBeLessThan(clusterRadius(60));
    expect(clusterRadius(60)).toBeLessThan(clusterRadius(500));
  });
});

describe('compactCount', () => {
  it('shortens thousands', () => {
    expect(compactCount(42)).toBe('42');
    expect(compactCount(1234)).toBe('1.2k');
    expect(compactCount(15400)).toBe('15k');
  });
});

describe('mapSport', () => {
  it('normalises known sports and folds the rest into OTHER', () => {
    expect(mapSport('running')).toBe('RUNNING');
    expect(mapSport('TRIATHLON')).toBe('TRIATHLON');
    expect(mapSport('DUATHLON')).toBe('OTHER');
    expect(mapSport(undefined)).toBe('OTHER');
  });
});

describe('sportSegments', () => {
  it('splits a group by sport share, in a stable order', () => {
    expect(sportSegments(['CYCLING', 'RUNNING', 'RUNNING', 'CYCLING'])).toEqual([
      { sport: 'RUNNING', from: 0, to: 50 },
      { sport: 'CYCLING', from: 50, to: 100 },
    ]);
  });
});

describe('escapeHtml', () => {
  it('escapes markup', () => {
    expect(escapeHtml('<b>"Rock" & Roll\'</b>')).toBe(
      '&lt;b&gt;&quot;Rock&quot; &amp; Roll&#39;&lt;/b&gt;',
    );
  });
});
