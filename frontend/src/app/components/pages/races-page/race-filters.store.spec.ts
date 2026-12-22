import { BreakpointObserver } from '@angular/cdk/layout';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Race } from '../../../services/race.service';
import { RaceCatalogStore } from './race-catalog.store';
import { RaceFiltersStore } from './race-filters.store';

const race = (patch: Partial<Race>) => ({ scheduledDate: '2999-05-01', ...patch }) as Race;

function setup(phone: boolean) {
  const catalog = {
    races: signal([
      race({ id: 'a', title: 'Marathon de Namur', sport: 'RUNNING', country: 'Belgium' }),
      race({ id: 'b', title: 'Tour de Nice', sport: 'CYCLING', country: 'France' }),
    ]),
    countriesFor: (sport: string | null) => (sport === 'CYCLING' ? ['France'] : ['Belgium']),
    loadCountries: vi.fn(),
    browse: vi.fn(),
  };
  TestBed.configureTestingModule({
    providers: [
      RaceFiltersStore,
      { provide: RaceCatalogStore, useValue: catalog },
      { provide: BreakpointObserver, useValue: { observe: () => of({ matches: phone }) } },
      { provide: TranslateService, useValue: { instant: (key: string) => key } },
    ],
  });
  const filters = TestBed.inject(RaceFiltersStore);
  filters.datePreset.set('all');
  return { filters, catalog };
}

const ids = (filters: RaceFiltersStore) => filters.filteredRaces().map((r) => r.id);

describe('RaceFiltersStore', () => {
  it('lists the races that match and clears everything at once', () => {
    const { filters } = setup(false);
    filters.selectSport('CYCLING');
    expect(ids(filters)).toEqual(['b']);
    expect(filters.isFiltered()).toBe(true);
    filters.resetAll();
    filters.datePreset.set('all');
    expect(ids(filters)).toHaveLength(2);
  });

  it('drops a country without races in the sport picked next', () => {
    const { filters, catalog } = setup(false);
    filters.selectSport('RUNNING');
    filters.selectCountry('Belgium');
    expect(catalog.browse).toHaveBeenCalledWith('RUNNING', 'Belgium');
    filters.selectSport('CYCLING');
    expect(filters.country()).toBeNull();
  });

  it('counts the country among the filters of the sheet on phones only', () => {
    const desktop = setup(false).filters;
    const before = desktop.filterCount();
    desktop.country.set('Belgium');
    expect(desktop.filterCount()).toBe(before);
    TestBed.resetTestingModule();

    const phone = setup(true).filters;
    phone.country.set('Belgium');
    expect(phone.filterCount()).toBe(before + 1);
    phone.resetSheetFilters();
    expect(phone.country()).toBeNull();
  });
});
