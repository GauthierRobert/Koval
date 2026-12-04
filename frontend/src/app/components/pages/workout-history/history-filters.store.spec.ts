import { describe, expect, it } from 'vitest';
import { firstValueFrom } from 'rxjs';
import {
  advancedFilterCount,
  EMPTY_HISTORY_FILTERS,
  hasAnyFilter,
  HistoryFiltersStore,
  toSessionFilters,
} from './history-filters.store';

describe('history filters', () => {
  it('counts only the advanced filters that are set', () => {
    expect(advancedFilterCount(EMPTY_HISTORY_FILTERS)).toBe(0);
    expect(
      advancedFilterCount({
        ...EMPTY_HISTORY_FILTERS,
        sport: 'RUNNING',
        from: '2026-01-01',
        tssMin: 0,
      }),
    ).toBe(2);
  });

  it('converts minutes to seconds and empty dates to null', () => {
    const f = toSessionFilters({ ...EMPTY_HISTORY_FILTERS, durationMin: 30, to: '' });
    expect(f.durationMinSec).toBe(1800);
    expect(f.to).toBeNull();
    expect(hasAnyFilter(f)).toBe(true);
    expect(hasAnyFilter(toSessionFilters(EMPTY_HISTORY_FILTERS))).toBe(false);
  });

  it('ignores NaN from cleared number inputs', () => {
    expect(toSessionFilters({ ...EMPTY_HISTORY_FILTERS, tssMax: NaN }).tssMax).toBeNull();
  });

  it('keeps the sport when the advanced filters are reset', async () => {
    const store = new HistoryFiltersStore();
    store.setSport('CYCLING');
    store.set('tssMin', 40);
    expect(await firstValueFrom(store.advancedCount$)).toBe(1);
    store.resetAdvanced();
    expect(store.snapshot).toEqual({ ...EMPTY_HISTORY_FILTERS, sport: 'CYCLING' });
  });
});
