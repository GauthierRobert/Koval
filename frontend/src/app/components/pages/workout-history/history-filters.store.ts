import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { distinctUntilChanged, map } from 'rxjs/operators';
import { SessionFilters } from '../../../services/history.service';

export type HistorySport = 'CYCLING' | 'RUNNING' | 'SWIMMING' | null;

/** Filter values as the user edits them (durations in minutes, empty date = no bound). */
export interface HistoryFilterState {
  sport: HistorySport;
  from: string;
  to: string;
  durationMin: number | null;
  durationMax: number | null;
  tssMin: number | null;
  tssMax: number | null;
}

export const EMPTY_HISTORY_FILTERS: HistoryFilterState = {
  sport: null,
  from: '',
  to: '',
  durationMin: null,
  durationMax: null,
  tssMin: null,
  tssMax: null,
};

const ADVANCED_KEYS = ['from', 'to', 'durationMin', 'durationMax', 'tssMin', 'tssMax'] as const;
export type AdvancedFilterKey = (typeof ADVANCED_KEYS)[number];

/** Number of advanced (non-sport) filters set — shown on the Filters button. */
export function advancedFilterCount(state: HistoryFilterState): number {
  return ADVANCED_KEYS.filter((k) => state[k] !== '' && state[k] != null).length;
}

/** Converts the edited values to the query the history API takes. */
export function toSessionFilters(state: HistoryFilterState): SessionFilters {
  const num = (v: number | null) => (v != null && !isNaN(v) ? v : null);
  const durMin = num(state.durationMin);
  const durMax = num(state.durationMax);
  return {
    sport: state.sport,
    from: state.from || null,
    to: state.to || null,
    durationMinSec: durMin != null ? durMin * 60 : null,
    durationMaxSec: durMax != null ? durMax * 60 : null,
    tssMin: num(state.tssMin),
    tssMax: num(state.tssMax),
  };
}

export function hasAnyFilter(f: SessionFilters): boolean {
  return Object.values(f).some((v) => v != null && v !== '');
}

/** Page-scoped state of the activity list filters (provided by the history page). */
@Injectable()
export class HistoryFiltersStore {
  private readonly state = new BehaviorSubject<HistoryFilterState>(EMPTY_HISTORY_FILTERS);

  readonly state$ = this.state.asObservable();
  readonly advancedCount$ = this.state$.pipe(map(advancedFilterCount), distinctUntilChanged());
  readonly query$: Observable<SessionFilters> = this.state$.pipe(
    map(toSessionFilters),
    distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
  );

  get snapshot(): HistoryFilterState {
    return this.state.value;
  }

  setSport(sport: HistorySport): void {
    this.patch({ sport });
  }

  set<K extends AdvancedFilterKey>(key: K, value: HistoryFilterState[K]): void {
    this.patch({ [key]: value } as Partial<HistoryFilterState>);
  }

  resetAdvanced(): void {
    this.state.next({ ...EMPTY_HISTORY_FILTERS, sport: this.state.value.sport });
  }

  /** Sport included. */
  resetAll(): void {
    this.state.next(EMPTY_HISTORY_FILTERS);
  }

  private patch(partial: Partial<HistoryFilterState>): void {
    this.state.next({ ...this.state.value, ...partial });
  }
}
