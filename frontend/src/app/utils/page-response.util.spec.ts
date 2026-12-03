import { describe, expect, it } from 'vitest';
import { toPageResponse } from './page-response.util';

describe('toPageResponse', () => {
  it('flattens a Spring PagedModel', () => {
    const page = toPageResponse({
      content: ['a', 'b'],
      page: { size: 50, number: 0, totalElements: 72, totalPages: 2 },
    });
    expect(page).toEqual({
      content: ['a', 'b'],
      size: 50,
      number: 0,
      totalElements: 72,
      totalPages: 2,
    });
  });

  it('keeps an already-flat page', () => {
    const page = toPageResponse({
      content: ['a'],
      totalElements: 1,
      totalPages: 1,
      number: 0,
      size: 20,
    });
    expect(page.totalElements).toBe(1);
    expect(page.totalPages).toBe(1);
  });
});
