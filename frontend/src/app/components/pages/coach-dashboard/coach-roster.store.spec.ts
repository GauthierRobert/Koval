import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom, of, throwError } from 'rxjs';

import { CoachRosterStore } from './coach-roster.store';
import { CoachService } from '../../../services/coach.service';
import { ClubService } from '../../../services/club.service';
import { CoachPlanningService } from '../../../services/coach-planning.service';
import { User } from '../../../services/auth.service';

const athlete = (id: string, groups: string[] = []): User =>
  ({ id, displayName: id.toUpperCase(), groups }) as unknown as User;

describe('CoachRosterStore', () => {
  let store: CoachRosterStore;
  let coach: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    coach = {
      getAthletes: vi.fn(() => of([athlete('a', ['g1']), athlete('b'), athlete('c', ['g1'])])),
      getAllGroups: vi.fn(() => of([])),
      removeAthleteGroup: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        CoachRosterStore,
        { provide: CoachService, useValue: coach },
        { provide: ClubService, useValue: { loadMyClubRoles: vi.fn(), myClubRoles$: of([]) } },
        {
          provide: CoachPlanningService,
          useValue: {
            getWeeklyCompliance: vi.fn(() =>
              of({
                weekStart: '',
                weekEnd: '',
                athletes: [{ athleteId: 'a', compliancePercent: 50 }],
              }),
            ),
          },
        },
      ],
    });
    store = TestBed.inject(CoachRosterStore);
  });

  it('loads the athletes', async () => {
    expect(await firstValueFrom(store.athletesPhase$)).toBe('loading');
    store.loadAthletes();
    expect(await firstValueFrom(store.athletesPhase$)).toBe('ready');
    expect((await firstValueFrom(store.athletes$)).map((a) => a.id)).toEqual(['a', 'b', 'c']);
    expect(store.findAthlete('b')?.id).toBe('b');
  });

  it('tells a failed load from an empty roster', async () => {
    coach['getAthletes'].mockReturnValue(throwError(() => new Error('down')));
    store.loadAthletes();
    expect(await firstValueFrom(store.athletesPhase$)).toBe('failed');
  });

  it('filters by a search on name, ignoring case and accents', async () => {
    coach['getAthletes'].mockReturnValue(
      of([
        { id: 'x', displayName: 'Élodie Martin' },
        { id: 'y', displayName: 'Bob', alias: 'rocket' },
      ] as unknown as User[]),
    );
    store.loadAthletes();
    store.setSearch('elo');
    expect((await firstValueFrom(store.filteredAthletes$)).map((a) => a.id)).toEqual(['x']);
    store.setSearch('ROCK');
    expect((await firstValueFrom(store.filteredAthletes$)).map((a) => a.id)).toEqual(['y']);
    store.clearFilters();
    expect(await firstValueFrom(store.search$)).toBe('');
  });

  it('keys this week compliance by athlete id', async () => {
    store.loadWeekCompliance();
    const byId = await firstValueFrom(store.complianceById$);
    expect(byId.get('a')?.compliancePercent).toBe(50);
  });

  it('toggles the group filter on and off', async () => {
    store.loadAthletes();
    store.toggleTagFilter('g1');
    expect(await firstValueFrom(store.activeTagFilter$)).toBe('g1');
    expect((await firstValueFrom(store.filteredAthletes$)).map((a) => a.id)).toEqual(['a', 'c']);
    store.toggleTagFilter('g1');
    expect(await firstValueFrom(store.activeTagFilter$)).toBeNull();
    store.toggleClubFilter('Club');
    store.clearFilters();
    expect(await firstValueFrom(store.activeClubFilter$)).toBeNull();
  });

  it('tracks the multi-selection in roster order and resets it on exit', async () => {
    store.loadAthletes();
    store.toggleMultiSelectMode();
    store.toggleAthleteSelection(athlete('c'));
    store.toggleAthleteSelection(athlete('a'));
    store.toggleAthleteSelection(athlete('b'));
    store.toggleAthleteSelection(athlete('b'));
    expect(store.multiSelectedAthletes().map((a) => a.id)).toEqual(['a', 'c']);

    store.exitMultiSelect();
    expect(await firstValueFrom(store.multiSelectMode$)).toBe(false);
    expect(store.multiSelectedAthletes()).toEqual([]);
  });

  it('leaving multi-select mode drops the selection', async () => {
    store.loadAthletes();
    store.toggleMultiSelectMode();
    store.toggleAthleteSelection(athlete('a'));
    store.toggleMultiSelectMode();
    expect((await firstValueFrom(store.multiSelectedIds$)).size).toBe(0);
  });

  it('keeps the group when removing it fails', () => {
    const a = athlete('a', ['g1', 'g2']);
    coach['removeAthleteGroup'].mockReturnValue(throwError(() => new Error('x')));
    const failed = vi.fn();
    store.removeGroup(a, 'g1').subscribe({ error: failed });
    expect(failed).toHaveBeenCalledOnce();
    expect(a.groups).toEqual(['g1', 'g2']);
    expect(coach['getAthletes']).not.toHaveBeenCalled();
  });

  it('reads the roster again once a group is removed: the athlete may have left it', () => {
    coach['removeAthleteGroup'].mockReturnValue(of(athlete('a')));
    store.removeGroup(athlete('a', ['g1']), 'g1').subscribe();
    expect(coach['getAthletes']).toHaveBeenCalledOnce();
    expect(coach['getAllGroups']).toHaveBeenCalledOnce();
  });
});
