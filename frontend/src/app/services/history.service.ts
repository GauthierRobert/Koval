import { toDateKey, toLocalDateTimeString } from '../utils/date.utils';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, ReplaySubject } from 'rxjs';
import { filter, map, tap } from 'rxjs/operators';
import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { SessionSummary } from './workout-session.util';
import { AuthService } from './auth.service';
import { FitExportService } from './fit-export.service';
import { MetricsService } from './metrics.service';
import { ErrorToastService } from './error-toast.service';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { failureMessage } from '../utils/failure-message.util';
import { TranslateService } from '@ngx-translate/core';
import { environment } from '../../environments/environment';
import { AlignmentScore } from '../models/alignment.model';
import type { TssSource } from './training-math.util';

export type RaceRole = 'RACE' | 'WARMUP' | 'NONE';

export interface SavedSession extends SessionSummary {
  id: string;
  date: Date;
  syncedToStrava: boolean;
  syncedToGarmin: boolean;
  tss?: number;
  /** True when {@link tss} was derived from RPE — UI may recompute optimistically on RPE change. */
  tssFromRpe?: boolean;
  /** How the backend computed {@link tss}: power, pace, heart rate (hrTSS), TRIMP or RPE. */
  tssSource?: TssSource;
  intensityFactor?: number;
  /** Cycling Normalized Power in watts (NP), computed from the FIT power stream. */
  normalizedPower?: number;
  fitFileId?: string;
  rpe?: number;
  scheduledWorkoutId?: string;
  /** Sub-threshold auto-association: a scheduled workout the user can confirm or reject. */
  suggestedScheduledWorkoutId?: string;
  suggestionScore?: number;
  /** User explicitly declared this session was not part of any planned workout. */
  unplanned?: boolean;
  /** Race the athlete classified this session against (set together with raceRole). */
  raceId?: string;
  /** Role within the race day — RACE bundles into the race chain, WARMUP keeps it separate. */
  raceRole?: RaceRole;
  clubSessionId?: string;
  stravaActivityId?: string;
  nolioActivityId?: string;
  /** Athlete-set bundle id — sessions sharing this id render as a manual group (brick / race / warmup chain). */
  groupId?: string | null;
  manuallyCreated?: boolean;
  totalDistance?: number | null;
  /** Moving duration in seconds (excludes pauses); undefined when the source didn't report it. */
  movingTime?: number;
  /** Athlete + coach/AI alignment ratings vs the scheduled workout; null until rated. */
  alignmentScore?: AlignmentScore | null;
  /** Just saved, but its FIT file (second-by-second data) could not be stored: save it again. */
  detailsMissing?: boolean;
}

/** Moving duration in seconds, falling back to elapsed total when moving time is unknown. */
export function sessionMovingSeconds(
  s: Pick<SavedSession, 'movingTime' | 'totalDuration'>,
): number {
  return s.movingTime && s.movingTime > 0 ? s.movingTime : s.totalDuration;
}

/**
 * Session distance in meters. Prefers the recorded total distance — Strava/FIT
 * report the device's measured value. The avgSpeed fallback multiplies by moving
 * time, because avgSpeed is moving-time-based; using elapsed total would inflate.
 */
export function sessionDistanceMeters(s: SavedSession): number {
  if (s.totalDistance != null && s.totalDistance > 0) return s.totalDistance;
  return s.avgSpeed > 0 ? s.avgSpeed * sessionMovingSeconds(s) : 0;
}

/** Race-on-this-day candidate returned by `GET /api/sessions/{id}/race-candidates`. */
export interface RaceCandidate {
  id: string;
  title: string;
  sport: string | null;
  location: string | null;
  distance: string | null;
  scheduledDate: string;
}

/** Ranked candidate returned by `GET /api/sessions/{id}/link-candidates`. */
export interface LinkCandidate {
  scheduledWorkoutId: string;
  title: string;
  sport: string | null;
  scheduledDate: string;
  plannedDurationSeconds: number | null;
  totalScore: number;
  sportScore: number;
  dateScore: number;
  durationScore: number;
  titleScore: number;
}

export interface SessionFilters {
  sport?: string | null;
  from?: string | null;
  to?: string | null;
  durationMinSec?: number | null;
  durationMaxSec?: number | null;
  tssMin?: number | null;
  tssMax?: number | null;
}

export interface HistoryState {
  sessions: SavedSession[];
  oldestWindowStart: string | null;
  hasMore: boolean;
  loading: boolean;
  /** The last request failed: what is shown may be incomplete, and an empty list proves nothing. */
  failed: boolean;
  filters: SessionFilters;
}

/** Why the requested session could not be opened: it is gone, or the request failed. */
export type SelectionError = 'missing' | 'failed';

/** Wire format the backend uses for SavedSession before client-side normalisation. */
interface RawSavedSession {
  id: string;
  title: string;
  totalDurationSeconds: number;
  avgPower: number;
  avgHR: number;
  avgCadence: number;
  avgSpeed?: number;
  blockSummaries?: SavedSession['blockSummaries'];
  sportType: SavedSession['sportType'];
  completedAt: string | number | Date;
  tss?: number | null;
  intensityFactor?: number | null;
  normalizedPower?: number | null;
  fitFileId?: string | null;
  rpe?: number | null;
  scheduledWorkoutId?: string | null;
  suggestedScheduledWorkoutId?: string | null;
  suggestionScore?: number | null;
  unplanned?: boolean | null;
  raceId?: string | null;
  raceRole?: RaceRole | null;
  clubSessionId?: string | null;
  stravaActivityId?: string | null;
  nolioActivityId?: string | null;
  groupId?: string | null;
  manuallyCreated?: boolean | null;
  totalDistance?: number | null;
  movingTimeSeconds?: number | null;
  alignmentScore?: AlignmentScore | null;
}

interface SessionWindowResponse {
  sessions: RawSavedSession[];
  windowStart: string;
  windowEnd: string;
  hasMore: boolean;
}

const DEFAULT_WEEKS = 8;

const EMPTY_FILTERS: SessionFilters = {};

/** The day after a `YYYY-MM-DD` day. */
function dayAfter(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return toDateKey(new Date(y, m - 1, d + 1));
}

/**
 * Where the first window of a filtered list ends: right after the "to" date when it is in the
 * past, so a filter on last year does not start by looking at the recent weeks.
 */
function firstWindowEnd(filters: SessionFilters): string | null {
  return filters.to && filters.to < toDateKey(new Date()) ? dayAfter(filters.to) : null;
}

/** The page or dialog shows a failed request itself: no toast on top. */
const SAID_IN_PLACE = new HttpContext().set(SILENT_ERRORS, true);

const initialHistoryState: HistoryState = {
  sessions: [],
  oldestWindowStart: null,
  hasMore: false,
  loading: true,
  failed: false,
  filters: EMPTY_FILTERS,
};

@Injectable({
  providedIn: 'root',
})
export class HistoryService {
  private readonly apiUrl = `${environment.apiUrl}/api/sessions`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private fitExport = inject(FitExportService);
  private metricsService = inject(MetricsService);
  private errorToast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  /**
   * Most-recent unfiltered window of sessions (default {@link DEFAULT_WEEKS}).
   * Drives dashboard widgets that compute against the current/previous week.
   * Updated only on initial load, save, delete, and patch — never on filter changes.
   */
  private sessionsSubject = new BehaviorSubject<SavedSession[]>([]);
  sessions$ = this.sessionsSubject.asObservable();

  private selectedSessionSubject = new BehaviorSubject<SavedSession | null>(null);
  selectedSession$ = this.selectedSessionSubject.asObservable();

  private loadingSubject = new BehaviorSubject<boolean>(true);
  loading$ = this.loadingSubject.asObservable();

  /** The recent sessions could not be loaded; the ones loaded before stay in {@link sessions$}. */
  private sessionsFailedSubject = new BehaviorSubject<boolean>(false);
  sessionsFailed$ = this.sessionsFailedSubject.asObservable();

  private selectionErrorSubject = new BehaviorSubject<SelectionError | null>(null);
  selectionError$ = this.selectionErrorSubject.asObservable();
  /** Session being fetched by {@link selectSessionById}; a later selection replaces it. */
  private requestedId: string | null = null;

  /**
   * Paginated, filterable view used by the workout-history page. Independent of
   * {@link sessions$} so applying a filter here does not affect dashboard metrics.
   */
  private historyStateSubject = new BehaviorSubject<HistoryState>(initialHistoryState);
  historyState$ = this.historyStateSubject.asObservable();
  historySessions$ = this.historyState$.pipe(map((s) => s.sessions));

  /**
   * Bumped whenever the history view is re-seeded (initial load / filter change) so
   * responses from superseded requests are dropped instead of overwriting newer state.
   */
  private historyGeneration = 0;

  /** The last request for the history view, to run again when it failed. */
  private lastHistoryRequest: () => void = () => this.loadInitialWindow();

  constructor() {
    this.authService.user$
      .pipe(
        filter((u) => !!u),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.loadInitialWindow());
  }

  reload(): void {
    this.loadInitialWindow();
  }

  /** "Try again" after {@link HistoryState.failed}: the recent weeks, the filters or older weeks. */
  retryHistory(): void {
    this.lastHistoryRequest();
  }

  /**
   * Fetches the most recent unfiltered window and re-seeds both {@link sessions$}
   * and {@link historyState$}. Any active filters are cleared.
   */
  private loadInitialWindow(): void {
    const generation = ++this.historyGeneration;
    this.lastHistoryRequest = () => this.loadInitialWindow();
    this.loadingSubject.next(true);
    this.sessionsFailedSubject.next(false);
    this.patchHistory({ loading: true, failed: false });

    this.http
      .get<SessionWindowResponse>(`${this.apiUrl}/window`, {
        params: this.buildParams(EMPTY_FILTERS, null, DEFAULT_WEEKS),
        context: SAID_IN_PLACE,
      })
      .subscribe({
        next: (resp) => {
          const parsed = resp.sessions.map(this.parseSession);
          this.sessionsSubject.next(parsed);
          this.refreshSelected(parsed);
          this.loadingSubject.next(false);
          if (generation !== this.historyGeneration) return;
          this.historyStateSubject.next({
            sessions: parsed,
            oldestWindowStart: resp.windowStart,
            hasMore: resp.hasMore,
            loading: false,
            failed: false,
            filters: EMPTY_FILTERS,
          });
        },
        error: () => {
          this.sessionsFailedSubject.next(true);
          this.loadingSubject.next(false);
          if (generation === this.historyGeneration) this.historyFailed();
        },
      });
  }

  /**
   * Applies new filters to the history view: discards the current accumulated list
   * and fetches a fresh first window. Does not touch {@link sessions$}.
   */
  setHistoryFilters(filters: SessionFilters): void {
    const normalized = this.normalizeFilters(filters);
    const generation = ++this.historyGeneration;
    this.lastHistoryRequest = () => this.setHistoryFilters(normalized);
    this.patchHistory({
      sessions: [],
      oldestWindowStart: null,
      hasMore: false,
      loading: true,
      failed: false,
      filters: normalized,
    });
    this.http
      .get<SessionWindowResponse>(`${this.apiUrl}/window`, {
        params: this.buildParams(normalized, firstWindowEnd(normalized), DEFAULT_WEEKS),
        context: SAID_IN_PLACE,
      })
      .subscribe({
        next: (resp) => {
          if (generation !== this.historyGeneration) return;
          const parsed = resp.sessions.map(this.parseSession);
          this.patchHistory({
            sessions: parsed,
            oldestWindowStart: resp.windowStart,
            hasMore: resp.hasMore,
            loading: false,
          });
        },
        error: () => {
          if (generation === this.historyGeneration) this.historyFailed();
        },
      });
  }

  /**
   * Fetches the next-older window and appends it to the history view. No-op while
   * a fetch is in flight or when the backend has signalled no more data.
   */
  loadOlderHistory(): void {
    const state = this.historyStateSubject.value;
    if (state.loading || !state.hasMore || !state.oldestWindowStart) return;

    const generation = this.historyGeneration;
    this.lastHistoryRequest = () => this.loadOlderHistory();
    this.patchHistory({ loading: true, failed: false });
    this.http
      .get<SessionWindowResponse>(`${this.apiUrl}/window`, {
        params: this.buildParams(state.filters, state.oldestWindowStart, DEFAULT_WEEKS),
        context: SAID_IN_PLACE,
      })
      .subscribe({
        next: (resp) => {
          // Filters changed while this page was in flight: don't append stale rows.
          if (generation !== this.historyGeneration) return;
          const parsed = resp.sessions.map(this.parseSession);
          this.patchHistory({
            sessions: [...this.historyStateSubject.value.sessions, ...parsed],
            oldestWindowStart: resp.windowStart,
            hasMore: resp.hasMore,
            loading: false,
          });
        },
        error: () => {
          if (generation === this.historyGeneration) this.historyFailed();
        },
      });
  }

  selectSession(session: SavedSession | null) {
    this.requestedId = null;
    this.selectionErrorSubject.next(null);
    this.selectedSessionSubject.next(session);
  }

  /**
   * Select a session by id, fetching it when it is not among the loaded weeks (deep links,
   * notifications, or activities imported with an older date).
   */
  selectSessionById(id: string): void {
    const loaded =
      this.historyStateSubject.value.sessions.find((s) => s.id === id) ??
      this.sessionsSubject.value.find((s) => s.id === id);
    if (loaded) {
      this.selectSession(loaded);
      return;
    }
    if (this.selectedSessionSubject.value?.id === id || this.requestedId === id) return;
    this.selectSession(null);
    this.requestedId = id;
    // The page says itself what went wrong: no toast on top.
    const context = SAID_IN_PLACE;
    this.http.get<RawSavedSession>(`${this.apiUrl}/${id}`, { context }).subscribe({
      next: (raw) => {
        if (this.requestedId === id) this.selectSession(this.parseSession(raw));
      },
      error: (err: HttpErrorResponse) => {
        if (this.requestedId !== id) return;
        this.requestedId = null;
        this.selectionErrorSubject.next(
          err.status >= 400 && err.status < 500 && err.status !== 429 ? 'missing' : 'failed',
        );
      },
    });
  }

  setSelectedSession(session: SavedSession) {
    this.selectSession(session);
  }

  /**
   * Stores a session and its FIT file. Calling it again for the same activity (same finish time and
   * duration) finishes the job: when only the file is missing, only the file is sent.
   *
   * Emits with `detailsMissing` when the session is stored but its file is not.
   *
   * @param completedAt when the activity actually happened (e.g. from an imported FIT file);
   *   omitted, the server records the time of saving.
   * @param select false for a save in the background: the activity on screen stays there.
   */
  saveSession(
    summary: SessionSummary,
    fitBuffer?: ArrayBuffer,
    completedAt?: Date,
    select = true,
  ): Observable<SavedSession> {
    // Emits the saved session once it is stored (and, with a FIT file, once its metrics are in).
    const result = new ReplaySubject<SavedSession>(1);
    const payload = {
      ...(completedAt ? { completedAt: toLocalDateTimeString(completedAt) } : {}),
      title: summary.title,
      totalDurationSeconds: summary.totalDuration,
      avgPower: summary.avgPower,
      avgHR: summary.avgHR,
      avgCadence: summary.avgCadence,
      avgSpeed: summary.avgSpeed,
      sportType: summary.sportType,
      blockSummaries: summary.blockSummaries,
      scheduledWorkoutId: summary.scheduledWorkoutId,
    };

    // Every caller shows a failed save where it happened: no toast on top.
    const context = SAID_IN_PLACE;
    this.http.post<RawSavedSession>(this.apiUrl, payload, { context }).subscribe({
      next: (saved) => {
        const session: SavedSession = {
          ...summary,
          id: saved.id,
          date: new Date(saved.completedAt),
          syncedToStrava: false,
          syncedToGarmin: false,
          history: [],
          tss: saved.tss ?? undefined,
          intensityFactor: saved.intensityFactor ?? undefined,
          fitFileId: saved.fitFileId ?? undefined,
          scheduledWorkoutId: saved.scheduledWorkoutId ?? summary.scheduledWorkoutId,
          suggestedScheduledWorkoutId: saved.suggestedScheduledWorkoutId ?? undefined,
          suggestionScore: saved.suggestionScore ?? undefined,
          unplanned: saved.unplanned ?? undefined,
        };
        this.sessionsSubject.next([session, ...this.sessionsSubject.value]);
        const state = this.historyStateSubject.value;
        if (this.matchesFilters(session, state.filters)) {
          this.patchHistory({ sessions: [session, ...state.sessions] });
        }
        if (select) this.selectedSessionSubject.next(session);
        this.notifyIfAutoLinked(summary.scheduledWorkoutId, saved);

        this.storeFit(session, this.fitOf(summary, fitBuffer, session.date), result);
      },
      error: (err: HttpErrorResponse) => {
        if (completedAt && err.error?.code === 'SESSION_DUPLICATE') {
          this.finishEarlierSave(summary, fitBuffer, completedAt, err, result, select);
        } else {
          result.error(err);
        }
      },
    });
    return result.asObservable();
  }

  /** Every activity of a day, whatever weeks and filters the list shows. Failures: no toast. */
  sessionsOn(date: Date): Observable<SavedSession[]> {
    const day = toDateKey(date);
    return this.http
      .get<SessionWindowResponse>(`${this.apiUrl}/window`, {
        params: this.buildParams({ from: day, to: day }, dayAfter(day), 1),
        context: SAID_IN_PLACE,
      })
      .pipe(map(({ sessions }) => sessions.map(this.parseSession)));
  }

  /** The file to store with a session: the one given, else one built from the recorded seconds. */
  private fitOf(summary: SessionSummary, given: ArrayBuffer | undefined, end: Date) {
    if (given) return given;
    if (!summary.history?.length) return null;
    try {
      return this.fitExport.buildFit(summary, end);
    } catch {
      return null; // nothing to send: the session keeps its summary
    }
  }

  /**
   * Uploads the FIT, then refreshes just this session (the server recomputes its metrics) rather
   * than reloading the recent window, which would drop an older imported activity.
   */
  private storeFit(
    session: SavedSession,
    fit: ArrayBuffer | null,
    result: ReplaySubject<SavedSession>,
  ): void {
    const done = (s: SavedSession) => {
      result.next(s);
      result.complete();
    };
    if (!fit) return done(session);
    this.metricsService.uploadFit(session.id, fit).subscribe({
      next: () =>
        this.http.get<RawSavedSession>(`${this.apiUrl}/${session.id}`).subscribe({
          next: (raw) => done(this.replaceSession(this.parseSession(raw))),
          error: () => done(session),
        }),
      error: (err) => {
        // The caller says it, with a way to try again.
        this.errorToast.dismissMessage(failureMessage(err, this.translate));
        done({ ...session, detailsMissing: true });
      },
    });
  }

  /**
   * The server already has this activity. Without its FIT file, an earlier save was cut short:
   * send the file. Otherwise it is a plain duplicate, reported as such.
   */
  private finishEarlierSave(
    summary: SessionSummary,
    fitBuffer: ArrayBuffer | undefined,
    completedAt: Date,
    duplicate: HttpErrorResponse,
    result: ReplaySubject<SavedSession>,
    select: boolean,
  ): void {
    this.sessionsOn(completedAt).subscribe({
      next: (sessions) => {
        const stored = sessions.find(
          (s) =>
            !s.fitFileId &&
            s.totalDuration === summary.totalDuration &&
            Math.abs(s.date.getTime() - completedAt.getTime()) < 1000,
        );
        const fit = stored && this.fitOf(summary, fitBuffer, stored.date);
        if (!stored || !fit) return result.error(duplicate);
        if (select) this.selectSession(stored);
        this.storeFit(stored, fit, result);
      },
      error: (err) => result.error(err),
    });
  }

  /** Swap a refreshed session into every list it appears in; returns it for chaining. */
  private replaceSession(updated: SavedSession): SavedSession {
    const swap = (s: SavedSession) => (s.id === updated.id ? updated : s);
    this.sessionsSubject.next(this.sessionsSubject.value.map(swap));
    this.patchHistory({ sessions: this.historyStateSubject.value.sessions.map(swap) });
    if (this.selectedSessionSubject.value?.id === updated.id)
      this.selectedSessionSubject.next(updated);
    return updated;
  }

  /**
   * Create a session by hand (no FIT, no live recording) from a form payload.
   * Backend computes TSS/IF from FTP if not supplied. The returned session is
   * prepended to both the dashboard and history views.
   */
  createManualSession(payload: {
    title: string;
    sportType: SavedSession['sportType'];
    completedAt: string;
    totalDurationSeconds: number;
    totalDistance: number | null;
    avgPower: number | null;
    avgHR: number | null;
    avgCadence: number | null;
    rpe: number | null;
  }): Observable<SavedSession> {
    const body = {
      title: payload.title,
      sportType: payload.sportType,
      completedAt: payload.completedAt,
      totalDurationSeconds: payload.totalDurationSeconds,
      totalDistance: payload.totalDistance,
      avgPower: payload.avgPower ?? 0,
      avgHR: payload.avgHR ?? 0,
      avgCadence: payload.avgCadence ?? 0,
      rpe: payload.rpe,
      manuallyCreated: true,
    };
    return this.http.post<RawSavedSession>(this.apiUrl, body).pipe(
      map((saved) => this.parseSession(saved)),
      tap((session) => {
        this.sessionsSubject.next([session, ...this.sessionsSubject.value]);
        const state = this.historyStateSubject.value;
        if (this.matchesFilters(session, state.filters)) {
          this.patchHistory({ sessions: [session, ...state.sessions] });
        }
        this.selectedSessionSubject.next(session);
      }),
    );
  }

  /** Set or clear the manual group bundle for a session (brick / race chain). */
  setSessionGroup(id: string, groupId: string | null): Observable<SavedSession> {
    return this.updateSession(id, { groupId } as Partial<SavedSession>);
  }

  /** Delete a completed session; local state is only updated once the backend confirms. */
  deleteSession(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`).pipe(tap(() => this.removeLocally(id)));
  }

  private removeLocally(id: string): void {
    this.sessionsSubject.next(this.sessionsSubject.value.filter((s) => s.id !== id));
    const state = this.historyStateSubject.value;
    this.patchHistory({ sessions: state.sessions.filter((s) => s.id !== id) });
    if (this.selectedSessionSubject.value?.id === id) {
      this.selectedSessionSubject.next(null);
    }
  }

  /** Ranked link candidates for the picker; ±3 days, same sport, PENDING, unlinked. */
  getLinkCandidates(sessionId: string): Observable<LinkCandidate[]> {
    const context = SAID_IN_PLACE;
    return this.http.get<LinkCandidate[]>(`${this.apiUrl}/${sessionId}/link-candidates`, {
      context,
    });
  }

  /** Firmly link a session to a scheduled workout; mirrors the backend onto local state. */
  linkToScheduledWorkout(sessionId: string, scheduledWorkoutId: string): Observable<SavedSession> {
    return this.http
      .post<RawSavedSession>(`${this.apiUrl}/${sessionId}/link/${scheduledWorkoutId}`, {})
      .pipe(
        map((raw) => this.parseSession(raw)),
        tap((session) => this.replaceLocally(session)),
      );
  }

  /** Clear the auto-suggestion without committing to a link. */
  dismissSuggestion(sessionId: string): Observable<SavedSession> {
    return this.http
      .post<RawSavedSession>(`${this.apiUrl}/${sessionId}/dismiss-suggestion`, {})
      .pipe(
        map((raw) => this.parseSession(raw)),
        tap((session) => this.replaceLocally(session)),
      );
  }

  /** Mark the session as unplanned to suppress future prompts. */
  markUnplanned(sessionId: string): Observable<SavedSession> {
    return this.http.post<RawSavedSession>(`${this.apiUrl}/${sessionId}/mark-unplanned`, {}).pipe(
      map((raw) => this.parseSession(raw)),
      tap((session) => this.replaceLocally(session)),
    );
  }

  /** Races the athlete has goals for whose scheduledDate matches this session's day. */
  getRaceCandidates(sessionId: string): Observable<RaceCandidate[]> {
    const context = SAID_IN_PLACE;
    return this.http.get<RaceCandidate[]>(`${this.apiUrl}/${sessionId}/race-candidates`, {
      context,
    });
  }

  /** Set the race classification (or dismiss the prompt with role=NONE). */
  classifyRace(sessionId: string, raceId: string | null, role: RaceRole): Observable<SavedSession> {
    return this.http
      .post<RawSavedSession>(`${this.apiUrl}/${sessionId}/classify-race`, { raceId, role })
      .pipe(
        map((raw) => this.parseSession(raw)),
        tap((session) => this.replaceLocally(session)),
      );
  }

  /** Remove a race classification entirely (clears raceId + raceRole), reverting to unclassified. */
  unclassifyRace(sessionId: string): Observable<SavedSession> {
    return this.http.post<RawSavedSession>(`${this.apiUrl}/${sessionId}/unclassify-race`, {}).pipe(
      map((raw) => this.parseSession(raw)),
      tap((session) => this.replaceLocally(session)),
    );
  }

  /** Undo a session→scheduled-workout link. */
  unlinkFromSchedule(sessionId: string): Observable<SavedSession> {
    return this.http.post<RawSavedSession>(`${this.apiUrl}/${sessionId}/unlink-schedule`, {}).pipe(
      map((raw) => this.parseSession(raw)),
      tap((session) => this.replaceLocally(session)),
    );
  }

  /**
   * Surfaces a "Linked to … — Undo" toast when the backend auto-associated this save
   * (i.e. the caller did not supply a scheduledWorkoutId but the saved record came back with one).
   */
  private notifyIfAutoLinked(
    suppliedScheduledWorkoutId: string | undefined,
    saved: RawSavedSession,
  ): void {
    if (suppliedScheduledWorkoutId) return;
    const linkedId = saved.scheduledWorkoutId;
    if (!linkedId) return;

    const message = this.translate.instant('WORKOUT_HISTORY.AUTO_LINKED_TOAST', {
      title: saved.title ?? '',
    });
    const undoLabel = this.translate.instant('WORKOUT_HISTORY.AUTO_LINKED_UNDO');
    this.errorToast.showWithAction(
      message,
      {
        label: undoLabel,
        undo: true,
        onClick: () => this.unlinkFromSchedule(saved.id).subscribe(),
      },
      'success',
    );
  }

  /** Replace a session in both dashboard and history views by id; no-op if absent. */
  private replaceLocally(session: SavedSession): void {
    const apply = (s: SavedSession) => (s.id === session.id ? session : s);
    this.sessionsSubject.next(this.sessionsSubject.value.map(apply));
    const state = this.historyStateSubject.value;
    this.patchHistory({ sessions: state.sessions.map(apply) });
    if (this.selectedSessionSubject.value?.id === session.id) {
      this.selectedSessionSubject.next(session);
    }
  }

  /** Merge a newly-set alignment rating into the dashboard, history, and selected-session state. */
  applyAlignment(sessionId: string, alignmentScore: AlignmentScore): void {
    const apply = (s: SavedSession) => (s.id === sessionId ? { ...s, alignmentScore } : s);
    this.sessionsSubject.next(this.sessionsSubject.value.map(apply));
    const state = this.historyStateSubject.value;
    this.patchHistory({ sessions: state.sessions.map(apply) });
    const selected = this.selectedSessionSubject.value;
    if (selected?.id === sessionId) {
      this.selectedSessionSubject.next({ ...selected, alignmentScore });
    }
  }

  updateSession(id: string, updates: Partial<SavedSession>): Observable<SavedSession> {
    return this.http.patch<SavedSession>(`${this.apiUrl}/${id}`, updates).pipe(
      tap((updated) => {
        const apply = (s: SavedSession) => (s.id === id ? { ...s, ...updated } : s);
        this.sessionsSubject.next(this.sessionsSubject.value.map(apply));
        const state = this.historyStateSubject.value;
        this.patchHistory({ sessions: state.sessions.map(apply) });
        if (this.selectedSessionSubject.value?.id === id) {
          this.selectedSessionSubject.next({ ...this.selectedSessionSubject.value, ...updated });
        }
      }),
    );
  }

  private parseSession = (s: RawSavedSession): SavedSession => ({
    title: s.title,
    totalDuration: s.totalDurationSeconds,
    avgPower: s.avgPower,
    avgHR: s.avgHR,
    avgCadence: s.avgCadence,
    avgSpeed: s.avgSpeed || 0,
    blockSummaries: s.blockSummaries || [],
    history: [],
    sportType: s.sportType,
    id: s.id,
    date: new Date(s.completedAt),
    syncedToStrava: false,
    syncedToGarmin: false,
    tss: s.tss ?? undefined,
    intensityFactor: s.intensityFactor ?? undefined,
    normalizedPower: s.normalizedPower ?? undefined,
    fitFileId: s.fitFileId ?? undefined,
    rpe: s.rpe ?? undefined,
    scheduledWorkoutId: s.scheduledWorkoutId ?? undefined,
    suggestedScheduledWorkoutId: s.suggestedScheduledWorkoutId ?? undefined,
    suggestionScore: s.suggestionScore ?? undefined,
    unplanned: s.unplanned ?? undefined,
    raceId: s.raceId ?? undefined,
    raceRole: s.raceRole ?? undefined,
    clubSessionId: s.clubSessionId ?? undefined,
    stravaActivityId: s.stravaActivityId ?? undefined,
    nolioActivityId: s.nolioActivityId ?? undefined,
    groupId: s.groupId ?? undefined,
    manuallyCreated: s.manuallyCreated ?? undefined,
    totalDistance: s.totalDistance ?? undefined,
    movingTime: s.movingTimeSeconds ?? undefined,
    alignmentScore: s.alignmentScore ?? undefined,
  });

  private buildParams(filters: SessionFilters, before: string | null, weeks: number): HttpParams {
    let params = new HttpParams().set('weeks', String(weeks));
    if (before) params = params.set('before', before);
    if (filters.sport) params = params.set('sport', filters.sport);
    if (filters.from) params = params.set('from', filters.from);
    if (filters.to) params = params.set('to', filters.to);
    if (filters.durationMinSec != null)
      params = params.set('durationMinSec', String(filters.durationMinSec));
    if (filters.durationMaxSec != null)
      params = params.set('durationMaxSec', String(filters.durationMaxSec));
    if (filters.tssMin != null) params = params.set('tssMin', String(filters.tssMin));
    if (filters.tssMax != null) params = params.set('tssMax', String(filters.tssMax));
    return params;
  }

  private normalizeFilters(f: SessionFilters): SessionFilters {
    return {
      sport: f.sport ?? null,
      from: f.from || null,
      to: f.to || null,
      durationMinSec: f.durationMinSec ?? null,
      durationMaxSec: f.durationMaxSec ?? null,
      tssMin: f.tssMin ?? null,
      tssMax: f.tssMax ?? null,
    };
  }

  /**
   * Lightweight filter-match used when a freshly-saved session is prepended to the
   * history view. Skips duration/tss because TSS may be coach-computed asynchronously.
   */
  private matchesFilters(s: SavedSession, f: SessionFilters): boolean {
    if (f.sport && s.sportType !== f.sport) return false;
    if (f.from && new Date(s.date) < new Date(f.from + 'T00:00:00')) return false;
    if (f.to && new Date(s.date) > new Date(f.to + 'T23:59:59')) return false;
    return true;
  }

  private historyFailed(): void {
    this.patchHistory({ loading: false, failed: true });
  }

  private patchHistory(patch: Partial<HistoryState>): void {
    this.historyStateSubject.next({ ...this.historyStateSubject.value, ...patch });
  }

  private refreshSelected(parsed: SavedSession[]): void {
    const current = this.selectedSessionSubject.value;
    if (current) {
      const refreshed = parsed.find((s) => s.id === current.id);
      if (refreshed) this.selectedSessionSubject.next(refreshed);
    }
  }
}
