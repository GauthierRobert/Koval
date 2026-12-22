import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient, HttpContext } from '@angular/common/http';
import { BehaviorSubject, combineLatest, forkJoin, Observable, of } from 'rxjs';
import { distinctUntilChanged, finalize, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { ReceivedTraining, Training } from '../models/training.model';
import { LoadPhase } from '../utils/loadable.util';
import { PageResponse, toPageResponse } from '../utils/page-response.util';

// Re-export all model types so existing imports from this file continue to work.
export * from '../models/training.model';

/** Workouts per library page (`GET /api/trainings/summary?page=`). */
export const TRAINING_PAGE_SIZE = 50;
/** Favorites first, then newest; `id` keeps the order stable across pages. */
const TRAINING_PAGE_SORT = 'sort=favorite,desc&sort=createdAt,desc&sort=id,desc';

/** Run a request once and replay its result to every caller (fire-and-forget or awaited). */
function hot<T>(req$: Observable<T>): Observable<T> {
  const shared$ = req$.pipe(shareReplay({ bufferSize: 1, refCount: false }));
  shared$.subscribe({ error: () => {} });
  return shared$;
}

/** Merge `incoming` into `current` by id: existing rows are replaced in place, new ones appended. */
function mergeById(current: Training[], incoming: Training[]): Training[] {
  const byId = new Map(incoming.map((t) => [t.id, t]));
  const merged = current.map((t) => byId.get(t.id) ?? t);
  const known = new Set(current.map((t) => t.id));
  return [...merged, ...incoming.filter((t) => !known.has(t.id))];
}

@Injectable({
  providedIn: 'root',
})
export class TrainingService {
  private apiUrl = `${environment.apiUrl}/api/trainings`;
  private http = inject(HttpClient);

  /**
   * The user's workout library as lightweight summaries (no `blocks`), loaded page by page.
   * Call {@link getTrainingById} when the workout structure is needed (detail, edit, ride).
   */
  private trainingsSubject = new BehaviorSubject<Training[]>([]);
  trainings$ = this.trainingsSubject.asObservable();

  /** True while {@link loadTrainings} is fetching the first page(s). */
  private trainingsLoadingSubject = new BehaviorSubject<boolean>(false);
  trainingsLoading$ = this.trainingsLoadingSubject.asObservable();

  /** The last {@link loadTrainings} failed: an empty {@link trainings$} then means nothing. */
  private trainingsFailedSubject = new BehaviorSubject<boolean>(false);
  trainingsFailed$ = this.trainingsFailedSubject.asObservable();

  /** What a screen can say of the library: a failed or running refresh keeps `ready` what is shown. */
  readonly trainingsPhase$: Observable<LoadPhase> = combineLatest([
    this.trainings$,
    this.trainingsLoading$,
    this.trainingsFailed$,
  ]).pipe(
    map(([trainings, loading, failed]): LoadPhase => {
      if (trainings.length) return 'ready';
      if (loading) return 'loading';
      return failed ? 'failed' : 'ready';
    }),
    distinctUntilChanged(),
  );

  /** True while further pages are fetched ({@link loadMoreTrainings} / {@link loadAllTrainings}). */
  private loadingMoreSubject = new BehaviorSubject<boolean>(false);
  loadingMoreTrainings$ = this.loadingMoreSubject.asObservable();

  /** True while the server still has pages that are not loaded. */
  private hasMoreSubject = new BehaviorSubject<boolean>(false);
  hasMoreTrainings$ = this.hasMoreSubject.asObservable();

  /** Size of the whole library according to the server. */
  private totalSubject = new BehaviorSubject<number>(0);
  trainingsTotal$ = this.totalSubject.asObservable();

  private nextPage = 0;
  private totalPages = 0;
  /** Bumped on every reset so the answers of a superseded load are dropped. */
  private generation = 0;
  private pendingFirst$: Observable<Training[]> | null = null;
  private pendingMore$: Observable<Training[]> | null = null;

  /** Full workouts (with `blocks`) already fetched, keyed by id. */
  private fullTrainingCache = new Map<string, Training>();

  private selectedTrainingSubject = new BehaviorSubject<Training | null>(null);
  selectedTraining$ = this.selectedTrainingSubject.asObservable();

  private receivedTrainingsSubject = new BehaviorSubject<ReceivedTraining[]>([]);
  receivedTrainings$ = this.receivedTrainingsSubject.asObservable();

  private static readonly FTP_STORAGE_KEY = 'koval_ftp';

  private ftpSubject = new BehaviorSubject<number | null>(this.loadFtp());
  ftp$ = this.ftpSubject.asObservable();

  private authService = inject(AuthService);
  private destroyRef = inject(DestroyRef);

  constructor() {
    // Reset per-user cached state on user change. HTTP loads are page-driven —
    // pages that need the list call loadTrainings() in their own ngOnInit so
    // navigating to unrelated pages (e.g. /chat) doesn't fetch trainings.
    this.authService.user$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.generation++;
      this.nextPage = 0;
      this.totalPages = 0;
      this.pendingFirst$ = null;
      this.pendingMore$ = null;
      this.trainingsLoadingSubject.next(false);
      this.trainingsFailedSubject.next(false);
      this.loadingMoreSubject.next(false);
      this.hasMoreSubject.next(false);
      this.totalSubject.next(0);
      this.selectedTrainingSubject.next(null);
      this.trainingsSubject.next([]);
      this.receivedTrainingsSubject.next([]);
      this.fullTrainingCache.clear();
    });
  }

  get currentFtp(): number | null {
    return this.ftpSubject.value;
  }

  private loadFtp(): number | null {
    const stored = localStorage.getItem(TrainingService.FTP_STORAGE_KEY);
    if (stored) {
      const parsed = parseInt(stored, 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    return null;
  }

  private fetchPage(page: number, silent = false): Observable<PageResponse<Training>> {
    return this.http
      .get<PageResponse<Training>>(
        `${this.apiUrl}/summary?page=${page}&size=${TRAINING_PAGE_SIZE}&${TRAINING_PAGE_SORT}`,
        { context: new HttpContext().set(SILENT_ERRORS, silent) },
      )
      .pipe(map((raw) => toPageResponse(raw)));
  }

  private applyPageInfo(page: PageResponse<Training>, loadedPages: number): void {
    this.totalPages = page.totalPages;
    this.nextPage = loadedPages;
    this.totalSubject.next(page.totalElements);
    this.hasMoreSubject.next(this.nextPage < this.totalPages);
  }

  /**
   * (Re)load the library summaries. Reloads as many pages as were already loaded (at least one)
   * so a refresh never shrinks a list the user scrolled through. Hot and replayable: callers
   * can fire-and-forget or subscribe for the loaded list.
   * `silent`: the screen shows {@link trainingsPhase$} itself, so a first load that fails raises no
   * toast (a failed refresh of a list on screen still does).
   */
  loadTrainings(options: { silent?: boolean } = {}): Observable<Training[]> {
    const silent = !!options.silent && !this.trainingsSubject.value.length;
    const gen = ++this.generation;
    const pages = Math.max(1, this.nextPage);
    this.pendingMore$ = null;
    this.loadingMoreSubject.next(false);
    this.trainingsLoadingSubject.next(true);
    const req$ = hot(
      forkJoin(Array.from({ length: pages }, (_, i) => this.fetchPage(i, silent))).pipe(
        map((responses) => {
          const list = mergeById(
            [],
            responses.flatMap((r) => r.content),
          );
          if (gen === this.generation) {
            this.applyPageInfo(responses[responses.length - 1], pages);
            this.trainingsSubject.next(list);
            this.trainingsFailedSubject.next(false);
          }
          return list;
        }),
        tap({
          // What was already loaded stays: a failed refresh empties nothing.
          error: () => {
            if (gen === this.generation) this.trainingsFailedSubject.next(true);
          },
        }),
        finalize(() => {
          if (gen !== this.generation) return;
          this.pendingFirst$ = null;
          this.trainingsLoadingSubject.next(false);
        }),
      ),
    );
    this.pendingFirst$ = req$;
    return req$;
  }

  /** Append the next page of the library (no-op while a page is loading or when all are loaded). */
  loadMoreTrainings(): Observable<Training[]> {
    if (this.pendingMore$) return this.pendingMore$;
    if (this.pendingFirst$ || !this.hasMoreSubject.value) return of(this.trainingsSubject.value);
    return this.loadPages(this.nextPage, this.nextPage + 1);
  }

  /**
   * Load every remaining page — for search/filters and pickers that must see the whole
   * library. Waits for a first load in flight, and starts one when nothing was loaded yet.
   * `refresh` first reloads the pages already loaded (picks up workouts created elsewhere,
   * e.g. through the MCP connector).
   */
  loadAllTrainings(options: { refresh?: boolean; silent?: boolean } = {}): Observable<Training[]> {
    const ready$: Observable<unknown> = options.refresh
      ? this.loadTrainings(options)
      : (this.pendingFirst$ ??
        this.pendingMore$ ??
        (this.nextPage === 0 ? this.loadTrainings(options) : of(null)));
    return hot(
      ready$.pipe(
        switchMap(() =>
          this.hasMoreSubject.value
            ? this.loadPages(this.nextPage, this.totalPages)
            : of(this.trainingsSubject.value),
        ),
      ),
    );
  }

  private loadPages(from: number, to: number): Observable<Training[]> {
    const gen = this.generation;
    this.loadingMoreSubject.next(true);
    const pages = Array.from({ length: Math.max(1, to - from) }, (_, i) => from + i);
    const req$: Observable<Training[]> = hot(
      forkJoin(pages.map((p) => this.fetchPage(p))).pipe(
        map((responses) => {
          if (gen !== this.generation) return this.trainingsSubject.value;
          this.applyPageInfo(responses[responses.length - 1], Math.max(this.nextPage, to));
          const list = mergeById(
            this.trainingsSubject.value,
            responses.flatMap((r) => r.content),
          );
          this.trainingsSubject.next(list);
          return list;
        }),
        finalize(() => {
          if (this.pendingMore$ !== req$) return;
          this.pendingMore$ = null;
          this.loadingMoreSubject.next(false);
        }),
      ),
    );
    this.pendingMore$ = req$;
    return req$;
  }

  /**
   * Full workout (with blocks): from the cache when already fetched, else from the server.
   * A page with its own "not found" state passes `pageShowsNotFound()` as `context`.
   */
  getTrainingById(id: string, context?: HttpContext): Observable<Training> {
    const cached = this.fullTrainingCache.get(id);
    if (cached) return of(cached);
    // Summaries have no `blocks`; a list row only counts when it came from a full response.
    const listed = this.trainingsSubject.value.find((t) => t.id === id && t.blocks !== undefined);
    if (listed) return of(listed);
    return this.http
      .get<Training>(`${this.apiUrl}/${id}`, { context })
      .pipe(tap((t) => this.fullTrainingCache.set(t.id, t)));
  }

  createTraining(training: Partial<Training>): Observable<Training> {
    return this.http
      .post<Training>(this.apiUrl, training)
      .pipe(tap((created) => this.addTrainingLocally(created)));
  }

  updateTraining(id: string, training: Partial<Training>): Observable<Training> {
    return this.http.put<Training>(`${this.apiUrl}/${id}`, training).pipe(
      tap((updated) => {
        this.fullTrainingCache.set(updated.id, updated);
        const current = this.trainingsSubject.value;
        const index = current.findIndex((t) => t.id === id);
        if (index !== -1) {
          // Copy before replacing: never mutate the array already emitted.
          const next = [...current];
          next[index] = updated;
          this.trainingsSubject.next(next);
        }
        if (this.selectedTrainingSubject.value?.id === id) {
          this.selectedTrainingSubject.next(updated);
        }
      }),
    );
  }

  selectTraining(training: Training | null): void {
    this.selectedTrainingSubject.next(training);
  }

  setFtp(ftp: number): void {
    this.ftpSubject.next(ftp);
    localStorage.setItem(TrainingService.FTP_STORAGE_KEY, String(ftp));
  }

  deleteTraining(id: string): Observable<void> {
    return this.http
      .delete<void>(`${this.apiUrl}/${id}`)
      .pipe(tap(() => this.removeTrainingLocally(id)));
  }

  duplicateTraining(id: string): Observable<Training> {
    return this.http
      .post<Training>(`${this.apiUrl}/${id}/duplicate`, {})
      .pipe(tap((copy) => this.addTrainingLocally(copy)));
  }

  private addTrainingLocally(training: Training): void {
    this.fullTrainingCache.set(training.id, training);
    this.trainingsSubject.next([training, ...this.trainingsSubject.value]);
    this.totalSubject.next(this.totalSubject.value + 1);
  }

  removeTrainingLocally(id: string): void {
    this.fullTrainingCache.delete(id);
    const before = this.trainingsSubject.value;
    const current = before.filter((t) => t.id !== id);
    if (current.length !== before.length) {
      this.totalSubject.next(Math.max(0, this.totalSubject.value - 1));
    }
    this.trainingsSubject.next(current);
    if (this.selectedTrainingSubject.value?.id === id) {
      this.selectedTrainingSubject.next(current.length > 0 ? current[0] : null);
    }
  }

  loadReceivedTrainings(): Observable<ReceivedTraining[]> {
    // Mirror loadTrainings(): hot, replayable observable so callers can
    // fire-and-forget or await the populated list.
    return hot(
      this.http
        .get<ReceivedTraining[]>(`${this.apiUrl}/received`)
        .pipe(tap((received) => this.receivedTrainingsSubject.next(received))),
    );
  }

  updateTrainingGroups(trainingId: string, groupIds: string[]): Observable<Training> {
    return this.http
      .put<Training>(`${this.apiUrl}/${trainingId}`, { groupIds })
      .pipe(tap((updated) => this.reconcileTraining(updated)));
  }

  /**
   * Toggle the favorite flag. Optimistic-update the cached list so the star
   * flips instantly; the server response then reconciles.
   */
  toggleFavorite(trainingId: string): Observable<Training> {
    const current = this.trainingsSubject.value;
    const idx = current.findIndex((t) => t.id === trainingId);
    const original = idx !== -1 ? current[idx] : null;
    if (idx !== -1) {
      const optimistic = { ...current[idx], favorite: !current[idx].favorite };
      const next = [...current];
      next[idx] = optimistic;
      this.trainingsSubject.next(next);
      if (this.selectedTrainingSubject.value?.id === trainingId) {
        this.selectedTrainingSubject.next(optimistic);
      }
    }
    return this.http.post<Training>(`${this.apiUrl}/${trainingId}/favorite`, {}).pipe(
      tap({
        next: (updated) => this.reconcileTraining(updated),
        // Roll back the optimistic flip so the star matches the server.
        error: () => {
          if (original) this.reconcileTraining(original);
        },
      }),
    );
  }

  /** Replace the tag set on a training. */
  updateTrainingTags(trainingId: string, tags: string[]): Observable<Training> {
    return this.http
      .put<Training>(`${this.apiUrl}/${trainingId}/tags`, { tags })
      .pipe(tap((updated) => this.reconcileTraining(updated)));
  }

  private reconcileTraining(updated: Training): void {
    if (updated.blocks !== undefined) this.fullTrainingCache.set(updated.id, updated);
    const current = this.trainingsSubject.value;
    const idx = current.findIndex((t) => t.id === updated.id);
    if (idx !== -1) {
      const next = [...current];
      next[idx] = { ...next[idx], ...updated };
      this.trainingsSubject.next(next);
    }
    if (this.selectedTrainingSubject.value?.id === updated.id) {
      this.selectedTrainingSubject.next({ ...this.selectedTrainingSubject.value, ...updated });
    }
  }
}
