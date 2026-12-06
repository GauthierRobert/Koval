import { describe, expect, it } from 'vitest';
import { clusterPoints, clusterSize, escapeHtml } from './race-map.utils';

describe('clusterPoints', () => {
  it('groups points of the same cell and averages their position', () => {
    const clusters = clusterPoints(
      [
        { item: 'a', x: 10, y: 10 },
        { item: 'b', x: 30, y: 20 },
        { item: 'c', x: 200, y: 200 },
      ],
      60,
    );
    expect(clusters).toHaveLength(2);
    const group = clusters.find((c) => c.items.length === 2)!;
    expect(group.items).toEqual(['a', 'b']);
    expect(group.x).toBe(20);
    expect(group.y).toBe(15);
  });

  it('keeps every point apart when clustering is off', () => {
    const clusters = clusterPoints(
      [
        { item: 'a', x: 1, y: 1 },
        { item: 'b', x: 1, y: 1 },
      ],
      0,
    );
    expect(clusters.map((c) => c.items)).toEqual([['a'], ['b']]);
  });

  it('handles negative pixel coordinates', () => {
    const clusters = clusterPoints(
      [
        { item: 'a', x: -5, y: -5 },
        { item: 'b', x: 5, y: 5 },
      ],
      60,
    );
    expect(clusters).toHaveLength(2);
  });
});

describe('clusterSize', () => {
  it('scales with the count', () => {
    expect(clusterSize(3)).toBe('sm');
    expect(clusterSize(10)).toBe('md');
    expect(clusterSize(120)).toBe('lg');
  });
});

describe('escapeHtml', () => {
  it('escapes markup', () => {
    expect(escapeHtml('<b>"Rock" & Roll\'</b>')).toBe(
      '&lt;b&gt;&quot;Rock&quot; &amp; Roll&#39;&lt;/b&gt;',
    );
  });
});
