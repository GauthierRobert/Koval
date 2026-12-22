import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  catchError,
  debounceTime,
  EMPTY,
  filter,
  finalize,
  map,
  Observable,
  switchMap,
} from 'rxjs';
import {
  CountryFacet,
  Race,
  RaceMapPin,
  RaceService,
  SportFacet,
} from '../../../services/race.service';
import { mergeRaces } from './races-page.utils';

/** Largest page the browse endpoint serves. */
const BROWSE_PAGE_SIZE = 100;

/**
 * Catalog state of the races page. The list and the map show the same races: every upcoming
 * race with a known location (light pins, one request), completed by the races fetched since
 * (a search, a sport and country, an opened or edited race), which also cover the few without a
 * location. Provided by the page, so it lives as long as the page.
 */
@Injectable()
export class RaceCatalogStore {
  private readonly raceService = inject(RaceService);
  private readonly destroyRef = inject(DestroyRef);

  readonly gpxUploading = signal<Record<string, boolean>>({});
  /** The first load is over (even if it failed). */
  readonly loaded = signal(false);
  /** The catalog could not be fetched: not the same as an empty one. */
  readonly failed = signal(false);

  private readonly pins = signal<RaceMapPin[]>([]);
  private readonly sportFacets = signal<SportFacet[]>([]);
  private readonly countryFacets = signal<Record<string, CountryFacet[]>>({});
  /** Full races, by id: they win over the light pins. */
  private readonly cache = signal<Record<string, Race>>({});

  readonly races = computed<Race[]>(() => mergeRaces(this.pins(), Object.values(this.cache())));

  /** Sports with at least one race, most races first. */
  readonly sports = computed<string[]>(() => {
    const known = this.races()
      .map((r) => r.sport)
      .filter(Boolean);
    return [...new Set([...this.sportFacets().map((f) => f.sport), ...known])].filter(Boolean);
  });

  /** Countries offered for a sport (or for every sport), by name. */
  countriesFor(sport: string | null): string[] {
    const fromRaces = this.races()
      .filter((r) => !sport || r.sport === sport)
      .map((r) => r.country);
    const fromFacets = sport ? (this.countryFacets()[sport] ?? []).map((f) => f.country) : [];
    return [...new Set([...fromRaces, ...fromFacets])]
      .filter((c): c is string => !!c)
      .sort((a, b) => a.localeCompare(b));
  }

  find(id: string): Race | null {
    return this.cache()[id] ?? this.pins().find((p) => p.id === id) ?? null;
  }

  /** Whether the race has its details (distances, course files…), not just its map pin. */
  isComplete(id: string): boolean {
    return id in this.cache();
  }

  load(): void {
    this.loadPins();
    this.raceService
      .getSportFacets()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (facets) => this.sportFacets.set(facets) });
  }

  private loadPins(): void {
    this.raceService
      .getMapPins()
      .pipe(
        finalize(() => this.loaded.set(true)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (pins) => {
          this.pins.set(pins);
          this.failed.set(false);
        },
        error: () => this.failed.set(this.races().length === 0),
      });
  }

  /** Makes a race available to {@link find}, with its details. */
  fetch(id: string): void {
    if (this.isComplete(id)) return;
    this.raceService
      .getRace(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (race) => this.store(race) });
  }

  /** Countries of a sport, including those whose races have no known location. */
  loadCountries(sport: string): void {
    if (this.countryFacets()[sport]) return;
    this.raceService
      .getCountryFacets(sport)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (facets) => this.countryFacets.update((c) => ({ ...c, [sport]: facets })),
      });
  }

  /** Searches the server too: it also knows the races without a location. */
  searchAsTyped(query$: Observable<string>): void {
    query$
      .pipe(
        map((q) => q.trim()),
        debounceTime(350),
        filter((q) => q.length >= 3),
        switchMap((q) => this.raceService.searchRaces(q).pipe(catchError(() => EMPTY))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((races) => this.storeAll(races));
  }

  browse(sport: string, country: string): void {
    this.raceService
      .browseRaces(sport, country, 0, BROWSE_PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (page) => this.storeAll(page.content) });
  }

  store(race: Race): void {
    this.storeAll([race]);
  }

  storeAll(races: Race[]): void {
    this.cache.update((c) => ({ ...c, ...Object.fromEntries(races.map((r) => [r.id, r])) }));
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
}
