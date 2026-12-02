import { describe, expect, it } from 'vitest';
import { buildLinkOptions } from './gazette-link-options';

describe('buildLinkOptions', () => {
  const start = '2026-11-30T00:00:00';
  const end = '2026-12-07T00:00:00';

  it('keeps only dated candidates inside [start, end), newest first', () => {
    const result = buildLinkOptions(
      [
        { id: 'a', title: 'Before', date: '2026-11-29T18:00:00' },
        { id: 'b', title: 'First day', date: '2026-11-30' },
        { id: 'c', title: 'Mid week', date: '2026-12-03T07:30:00' },
        { id: 'd', title: 'End is exclusive', date: '2026-12-07T00:00:00' },
        { id: 'e', title: 'Undated', date: null },
      ],
      start,
      end,
    );
    expect(result.map((o) => o.id)).toEqual(['c', 'b']);
  });

  it('returns an empty list when nothing falls in the period', () => {
    expect(buildLinkOptions([{ id: 'a', title: 'Old', date: '2025-01-01' }], start, end)).toEqual(
      [],
    );
  });
});
