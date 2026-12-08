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
 */
@Injectable()
export class RaceCatalogStore {
  private readonly raceService = inject(RaceService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sportFacets = signal<SportFacet[]>([]);
  readonly countryFacets = signal<CountryFacet[]>([]);
  readonly selectedSport = signal<string | null>(null);
  readonly selectedCountry = signal<string | null>(null);
  readonly facetsLoaded = signal(false);
  readonly loading = signal(false);
  readonly gpxUploading = signal<Record<string, boolean>>({});
  /** Every upcoming race with a location (all sports, all countries), for the map. */
  readonly mapPins = signal<RaceMapPin[]>([]);

  private readonly page = signal<PageResponse<Race> | null>(null);
  private readonly pageIndex = signal(0);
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
          this.sportFacets.set(facets);
          this.facetsLoaded.set(true);
          if (!this.selectedSport() && facets.length > 0) this.selectSport(facets[0].sport);
        },
        error: () => this.facetsLoaded.set(true),
      });
  }

  /** Browses a sport, in `country` when it has races there, else in its first country. */
  selectSport(sport: string, country?: string): void {
    if (this.selectedSport() === sport) return;
    this.selectedSport.set(sport);
    this.selectedCountry.set(null);
    this.countryFacets.set([]);
    this.page.set(null);
    this.loading.set(true);
    this.raceService
      .getCountryFacets(sport)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (facets) => {
          this.countryFacets.set(facets);
          const wanted = facets.find((f) => !!country && f.country === country) ?? facets[0];
          if (wanted) this.selectCountry(wanted.country);
          else this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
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
    const sport = this.selectedSport();
    const country = this.selectedCountry();
    if (!sport || !country) return;
    this.loading.set(true);
    this.raceService
      .browseRaces(sport, country, this.pageIndex(), 50)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          // "Load more" adds the next races under the ones already listed.
          this.page.update((prev) =>
            prev && page.number > 0
              ? { ...page, content: [...prev.content, ...page.content] }
              : page,
          );
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }
}
