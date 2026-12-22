import { BreakpointObserver } from '@angular/cdk/layout';
import { computed, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { DistanceCategory, Race, RaceMapPin } from '../../../services/race.service';
import { countryName } from './country-name';
import { RaceCatalogStore } from './race-catalog.store';
import {
  activeFilterCount,
  applyRaceFilters,
  byDateThenTitle,
  dateLabelKey,
  DatePreset,
  DISTANCE_PRESETS_BY_SPORT,
  VerifiedFilter,
} from './races-page.utils';

/** Below this width the country goes into the filter sheet, so the list starts higher. */
const PHONE_QUERY = '(max-width: 768px)';

/** What the athlete looks for in the catalog, and the races that match. Provided by the page. */
@Injectable()
export class RaceFiltersStore {
  private readonly catalog = inject(RaceCatalogStore);
  private readonly translate = inject(TranslateService);

  readonly phone = toSignal(
    inject(BreakpointObserver)
      .observe(PHONE_QUERY)
      .pipe(map((state) => state.matches)),
    { initialValue: false },
  );

  readonly sport = signal<string | null>(null);
  readonly country = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly distanceFilters = signal<ReadonlySet<DistanceCategory>>(new Set());
  readonly datePreset = signal<DatePreset>('12m');
  readonly verifiedFilter = signal<VerifiedFilter>('all');

  readonly countries = computed(() => this.catalog.countriesFor(this.sport()));

  readonly distancePresets = computed(() => DISTANCE_PRESETS_BY_SPORT[this.sport() ?? ''] ?? []);

  /** Filters set in the sheet, which also holds the country on phones. */
  readonly filterCount = computed(
    () =>
      activeFilterCount({
        distances: this.distanceFilters(),
        datePreset: this.datePreset(),
        verified: this.verifiedFilter(),
      }) + (this.phone() && this.country() ? 1 : 0),
  );

  readonly isFiltered = computed(
    () => this.filterCount() > 0 || !!this.sport() || !!this.country() || !!this.searchQuery(),
  );

  /** The period the list covers, as text ("Next 12 months", "2027"). */
  readonly period = computed(() => {
    const preset = this.datePreset();
    const key = dateLabelKey(preset);
    return key ? (this.translate.instant(key) as string) : preset.slice(1);
  });

  private readonly criteria = computed(() => ({
    query: this.searchQuery(),
    keywords: (race: Race) => this.keywords(race),
    sport: this.sport(),
    country: this.country(),
    distances: this.distanceFilters(),
    verified: this.verifiedFilter(),
    datePreset: this.datePreset(),
  }));

  /** Chronological: the next race first, so the list reads like a season calendar. */
  readonly filteredRaces = computed<Race[]>(() =>
    applyRaceFilters(this.catalog.races(), this.criteria()).sort(byDateThenTitle),
  );

  /** The listed races that have a known location. */
  readonly mapPins = computed<RaceMapPin[]>(() =>
    this.filteredRaces().filter((r): r is Race & RaceMapPin => !!r.latitude && !!r.longitude),
  );

  selectSport(sport: string | null): void {
    this.sport.set(sport);
    this.distanceFilters.set(new Set());
    if (sport) this.catalog.loadCountries(sport);
    const country = this.country();
    if (country && !this.countries().includes(country)) this.country.set(null);
    this.completeList();
  }

  selectCountry(country: string | null): void {
    this.country.set(country);
    this.completeList();
  }

  /** Adds the races the map does not know (no location) to the browsed sport and country. */
  private completeList(): void {
    const sport = this.sport();
    const country = this.country();
    if (sport && country) this.catalog.browse(sport, country);
  }

  toggleDistance(category: DistanceCategory): void {
    this.distanceFilters.update((s) => {
      const next = new Set(s);
      if (!next.delete(category)) next.add(category);
      return next;
    });
  }

  /** The words shown on a race's row, so typing them finds it ("semi belgique"). */
  private keywords(race: Race): string {
    const labels = [
      'RACES.SPORT_' + (race.sport || 'OTHER').toUpperCase(),
      ...(race.distanceCategory ? ['RACES.DISTANCE_' + race.distanceCategory] : []),
    ];
    return [...labels.map((k) => this.translate.instant(k)), countryName(race.country ?? '')].join(
      ' ',
    );
  }

  resetSheetFilters(): void {
    if (this.phone()) this.country.set(null);
    this.distanceFilters.set(new Set());
    this.datePreset.set('12m');
    this.verifiedFilter.set('all');
  }

  resetAll(): void {
    this.resetSheetFilters();
    this.sport.set(null);
    this.country.set(null);
    this.searchQuery.set('');
  }
}
