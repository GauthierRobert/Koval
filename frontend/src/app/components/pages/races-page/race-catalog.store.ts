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
import { TranslateService } from '@ngx-translate/core';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { GpxFileError, readGpxCourse } from '../pacing/gpx-course.util';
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
  private readonly translate = inject(TranslateService);
  private readonly toasts = inject(ErrorToastService);

  readonly gpxUploading = signal<Record<string, boolean>>({});
  /** Why a course file was not added, keyed `<raceId>_<discipline>` like the uploads. */
  readonly gpxErrors = signal<Record<string, string>>({});
  /** Races whose details could not be loaded. */
  readonly detailFailed = signal<ReadonlySet<string>>(new Set());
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
      .subscribe({ next: (facets) => this.sportFacets.set(facets), error: () => undefined });
  }

  private loadPins(): void {
    // Nothing on screen yet, or an error to try again: show that it is loading.
    if (this.races().length === 0) {
      this.failed.set(false);
      this.loaded.set(false);
    }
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
    const setFailed = (failed: boolean) =>
      this.detailFailed.update((ids) => {
        const next = new Set(ids);
        if (failed) next.add(id);
        else next.delete(id);
        return next;
      });
    setFailed(false);
    this.raceService
      .getRace(id, true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (race) => this.store(race), error: () => setFailed(true) });
  }

  /** Countries of a sport, including those whose races have no known location. */
  loadCountries(sport: string): void {
    if (this.countryFacets()[sport]) return;
    this.raceService
      .getCountryFacets(sport)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (facets) => this.countryFacets.update((c) => ({ ...c, [sport]: facets })),
        error: () => undefined,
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
      .subscribe({ next: (page) => this.storeAll(page.content), error: () => undefined });
  }

  store(race: Race): void {
    this.storeAll([race]);
  }

  storeAll(races: Race[]): void {
    this.cache.update((c) => ({ ...c, ...Object.fromEntries(races.map((r) => [r.id, r])) }));
  }

  /** Checks the file here first: the server's refusal comes late and in technical English. */
  async uploadGpx(race: Race, discipline: string, file: File): Promise<void> {
    const key = race.id + '_' + discipline;
    const setUploading = (v: boolean) => this.gpxUploading.update((g) => ({ ...g, [key]: v }));
    const setError = (text: string) => this.gpxErrors.update((e) => ({ ...e, [key]: text }));
    setError('');
    setUploading(true);
    let course: File;
    try {
      course = (await readGpxCourse(file)).file;
    } catch (e) {
      const code = e instanceof GpxFileError ? e.code : 'UNREADABLE';
      setError(this.translate.instant('PACING.GPX_ERROR_' + code));
      setUploading(false);
      return;
    }
    this.raceService
      .uploadGpx(race.id, discipline, course)
      .pipe(
        switchMap(() => this.raceService.getRace(race.id)),
        finalize(() => setUploading(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updated) => this.store(updated),
        error: (error: unknown) => {
          const message = failureMessage(error, this.translate);
          this.toasts.dismissMessage(message);
          setError(message);
        },
      });
  }

  /** `field` shows what is stored: the accepted number, or the old one when it was not saved. */
  setLoops(race: Race, discipline: string, field: HTMLInputElement): void {
    const key = `${discipline}GpxLoops` as 'swimGpxLoops' | 'bikeGpxLoops' | 'runGpxLoops';
    const loops = Math.max(1, Math.min(99, Math.round(Number(field.value)) || 1));
    field.value = String(loops);
    this.raceService
      .updateRace(race.id, { [key]: loops })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.store(updated),
        error: () => (field.value = String(race[key] ?? 1)),
      });
  }
}
