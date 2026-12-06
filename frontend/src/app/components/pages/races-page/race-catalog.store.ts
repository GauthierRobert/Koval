import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import {
  CountryFacet,
  PageResponse,
  Race,
  RaceMapPin,
  RaceService,
  SportFacet,
} from '../../../services/race.service';
import { replaceRaceInPage } from './races-page.utils';

/**
 * Catalog state of the races page: sport and country facets, the browsed page of races and
 * every race fetched or edited since. Provided by the page, so it lives as long as the page.
 * Sports combine: none picked shows every sport, otherwise any of the picked ones.
 */
@Injectable()
export class RaceCatalogStore {
  private readonly raceService = inject(RaceService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sportFacets = signal<SportFacet[]>([]);
  readonly countryFacets = signal<CountryFacet[]>([]);
  /** Picked sports (upper case); empty = every sport. */
  readonly selectedSports = signal<ReadonlySet<string>>(new Set());
  readonly selectedCountry = signal<string | null>(null);
  readonly facetsLoaded = signal(false);
  readonly loading = signal(false);
  readonly gpxUploading = signal<Record<string, boolean>>({});
  /** Every upcoming race with a location (all sports, all countries), for the map. */
  readonly mapPins = signal<RaceMapPin[]>([]);

  private readonly page = signal<PageResponse<Race> | null>(null);
  private readonly pageIndex = signal(0);
  /** Latest country request: quick chip taps must not let an older answer win. */
  private countryRequest = 0;
  /** Races fetched or edited since the page loaded: newer data wins over the browse page. */
  private readonly cache = signal<Record<string, Race>>({});

  readonly races = computed<Race[]>(() => {
    const cache = this.cache();
    return (this.page()?.content ?? []).map((r) => cache[r.id] ?? r);
  });

  readonly hasMore = computed(() => {
    const p = this.page();
    return !!p && this.pageIndex() < p.totalPages - 1;
  });

  find(id: string): Race | null {
    return this.cache()[id] ?? this.page()?.content.find((r) => r.id === id) ?? null;
  }

  loadMapPins(): void {
    this.raceService
      .getMapPins()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (pins) => this.mapPins.set(pins) });
  }

  /** Makes a race available to {@link find} even when it is not on the browsed page. */
  fetch(id: string): void {
    if (this.find(id)) return;
    this.raceService
      .getRace(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (race) => this.store(race) });
  }

  loadSportFacets(): void {
    this.raceService
      .getSportFacets()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (all) => {
          // Races without a sport cannot be browsed and have no label.
          const facets = all.filter((f) => !!f.sport);
          const first = !this.facetsLoaded();
          this.sportFacets.set(facets);
          this.facetsLoaded.set(true);
          if (first && facets.length > 0) this.loadCountries();
        },
        error: () => this.facetsLoaded.set(true),
      });
  }

  /** Adds or removes a sport from the selection. */
  toggleSport(sport: string): void {
    const next = new Set(this.selectedSports());
    if (!next.delete(sport.toUpperCase())) next.add(sport.toUpperCase());
    this.selectedSports.set(next);
    this.loadCountries();
  }

  /** Back to every sport. */
  showAllSports(): void {
    if (this.selectedSports().size === 0) return;
    this.selectedSports.set(new Set());
    this.loadCountries();
  }

  /** Countries of the picked sports; keeps the browsed country when it still has races. */
  private loadCountries(): void {
    const keep = this.selectedCountry();
    const request = ++this.countryRequest;
    this.page.set(null);
    this.loading.set(true);
    this.raceService
      .getCountryFacets(this.sportList())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (facets) => {
          if (request !== this.countryRequest) return;
          this.countryFacets.set(facets);
          const country = facets.find((f) => f.country === keep) ?? facets[0];
          if (country) this.selectCountry(country.country);
          else {
            this.selectedCountry.set(null);
            this.loading.set(false);
          }
        },
        error: () => this.loading.set(false),
      });
  }

  /** Sorted, so the same selection always makes the same request (and backend cache entry). */
  private sportList(): string[] {
    return [...this.selectedSports()].sort();
  }

  selectCountry(country: string): void {
    this.selectedCountry.set(country);
    this.pageIndex.set(0);
    this.loadPage();
  }

  loadMore(): void {
    if (!this.hasMore()) return;
    this.pageIndex.update((p) => p + 1);
    this.loadPage();
  }

  store(race: Race): void {
    this.cache.update((c) => ({ ...c, [race.id]: race }));
    this.page.update((p) => (p ? replaceRaceInPage(p, race) : p));
  }

  uploadGpx(race: Race, discipline: string, file: File): void {
    const key = race.id + '_' + discipline;
    const setUploading = (v: boolean) => this.gpxUploading.update((g) => ({ ...g, [key]: v }));
    setUploading(true);
    this.raceService
      .uploadGpx(race.id, discipline, file)
      .pipe(
        switchMap(() => this.raceService.getRace(race.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updated) => {
          this.store(updated);
          setUploading(false);
        },
        error: () => setUploading(false),
      });
  }

  setLoops(race: Race, discipline: string, loops: number): void {
    const key = `${discipline}GpxLoops` as 'swimGpxLoops' | 'bikeGpxLoops' | 'runGpxLoops';
    this.raceService
      .updateRace(race.id, { [key]: Math.max(1, Math.min(99, loops || 1)) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (updated) => this.store(updated) });
  }

  private loadPage(): void {
    const country = this.selectedCountry();
    if (!country) return;
    this.loading.set(true);
    this.raceService
      .browseRaces(this.sportList(), country, this.pageIndex(), 50)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.page.set(page);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }
}
