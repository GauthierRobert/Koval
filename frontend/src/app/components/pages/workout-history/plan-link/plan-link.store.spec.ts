import { TestBed } from '@angular/core/testing';
import { firstValueFrom, NEVER, of, throwError } from 'rxjs';
import { filter } from 'rxjs/operators';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryService, LinkCandidate, SavedSession } from '../../../../services/history.service';
import { PlanLinkToasts } from './plan-link-toasts.service';
import { matchLabelKey, matchReasonKeys, PlanLinkStore } from './plan-link.store';

const candidate = (id: string, extra: Partial<LinkCandidate> = {}) =>
  ({
    scheduledWorkoutId: id,
    totalScore: 40,
    dateScore: 0,
    durationScore: 0,
    titleScore: 0,
    ...extra,
  }) as LinkCandidate;

describe('PlanLinkStore', () => {
  const history = {
    getLinkCandidates: vi.fn(),
    linkToScheduledWorkout: vi.fn(),
    markUnplanned: vi.fn(),
  };
  const toasts = { linked: vi.fn() };
  let store: PlanLinkStore;
  const settled = () =>
    firstValueFrom(store.state$.pipe(filter((s) => !!s && s.status !== 'loading')));

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        PlanLinkStore,
        { provide: HistoryService, useValue: history },
        { provide: PlanLinkToasts, useValue: toasts },
      ],
    });
    store = TestBed.inject(PlanLinkStore);
  });

  it('proposes the suggested workout, else the best one', async () => {
    history.getLinkCandidates.mockReturnValue(of([candidate('a'), candidate('b')]));
    store.open({ id: 's1', suggestedScheduledWorkoutId: 'b' } as SavedSession);
    await settled();
    expect(store.selectedId()).toBe('b');
    store.open({ id: 's2' } as SavedSession);
    await settled();
    expect(store.selectedId()).toBe('a');
  });

  it('tells a failed load from no candidate, and loads again', async () => {
    history.getLinkCandidates.mockReturnValueOnce(throwError(() => new Error('down')));
    store.open({ id: 's1' } as SavedSession);
    const states: (string | undefined)[] = [];
    store.state$.subscribe((s) => states.push(s?.status));
    expect(states.at(-1)).toBe('failed');
    history.getLinkCandidates.mockReturnValue(of([]));
    store.retry();
    expect(states.at(-1)).toBe('ready');
  });

  it('keeps the choice and the reason when saving fails, and saves once at a time', () => {
    history.getLinkCandidates.mockReturnValue(of([candidate('a')]));
    store.open({ id: 's1' } as SavedSession);
    store.state$.subscribe();
    const down = new Error('down');
    history.linkToScheduledWorkout.mockReturnValueOnce(throwError(() => down));
    store.link().subscribe({ error: () => undefined });
    expect(store.saveError()).toBe(down);
    expect(store.selectedId()).toBe('a');
    expect(store.submitting()).toBe(false);

    history.linkToScheduledWorkout.mockReturnValue(NEVER);
    store.link().subscribe();
    expect(store.saveError()).toBeNull();
    store.link().subscribe({ error: () => undefined });
    expect(history.linkToScheduledWorkout).toHaveBeenCalledTimes(2);
  });

  it('says what linking did, once it is saved', () => {
    store.open({ id: 's1' } as SavedSession);
    store.selectedId.set('a');
    history.linkToScheduledWorkout.mockReturnValue(throwError(() => new Error('down')));
    store.link().subscribe({ error: () => undefined });
    expect(toasts.linked).not.toHaveBeenCalled();

    history.linkToScheduledWorkout.mockReturnValue(of({}));
    store.link().subscribe();
    expect(toasts.linked).toHaveBeenCalledExactlyOnceWith('s1');
  });

  it('says a match in words', () => {
    const close = candidate('a', { totalScore: 85, dateScore: 20, durationScore: 25 });
    expect(matchLabelKey(close)).toBe('WORKOUT_HISTORY.LINK_MATCH_GOOD');
    expect(matchReasonKeys(close)).toEqual([
      'WORKOUT_HISTORY.LINK_REASON_DAY',
      'WORKOUT_HISTORY.LINK_REASON_DURATION',
    ]);
    const far = candidate('b', { totalScore: 40, durationScore: 10 });
    expect(matchLabelKey(far)).toBe('WORKOUT_HISTORY.LINK_MATCH_POSSIBLE');
    expect(matchReasonKeys(far)).toEqual([]);
  });
});
