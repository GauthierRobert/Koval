import { HttpContext } from '@angular/common/http';
import { BehaviorSubject, distinctUntilChanged, map, Observable, Subscription } from 'rxjs';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';

/** `ready` also covers a refresh in flight, or a refresh that failed: what is shown stays. */
export type LoadPhase = 'loading' | 'failed' | 'ready';

/**
 * A value a service keeps for several screens, with what a screen must know about it: still
 * loading, could not be loaded, or there. For a request owned by one component, use `loadState`.
 *
 *   private readonly groups = new Loadable<ClubGroup[]>([]);
 *   readonly groups$ = this.groups.value$;
 *   readonly groupsPhase$ = this.groups.phase$;
 *   loadGroups(id: string) {
 *     this.groups.load((context) => this.http.get<ClubGroup[]>(url, { context }), id);
 *   }
 *
 * The context keeps the error toast quiet while the screen itself says that the load failed; a
 * failed refresh of something already shown still gets its toast.
 */
export class Loadable<T> {
  private readonly valueSubject: BehaviorSubject<T>;
  private readonly phaseSubject = new BehaviorSubject<LoadPhase>('loading');
  private request: Subscription | null = null;
  private key = '';

  readonly value$: Observable<T>;
  readonly phase$ = this.phaseSubject.pipe(distinctUntilChanged());
  readonly loading$ = this.phase$.pipe(map((phase) => phase === 'loading'));
  readonly failed$ = this.phase$.pipe(map((phase) => phase === 'failed'));

  constructor(private readonly empty: T) {
    this.valueSubject = new BehaviorSubject<T>(empty);
    this.value$ = this.valueSubject.asObservable();
  }

  get value(): T {
    return this.valueSubject.value;
  }

  /** A request is on its way. */
  get inFlight(): boolean {
    return !!this.request && !this.request.closed;
  }

  /** The latest call wins. A new `key` (another club, another season) drops the old value first. */
  load(request: (context: HttpContext) => Observable<T>, key = ''): void {
    this.request?.unsubscribe();
    if (key !== this.key) this.reset();
    this.key = key;
    const shown = this.phaseSubject.value === 'ready';
    if (!shown) this.phaseSubject.next('loading');
    this.request = request(new HttpContext().set(SILENT_ERRORS, !shown)).subscribe({
      next: (value) => {
        this.valueSubject.next(value);
        this.phaseSubject.next('ready');
      },
      error: () => {
        if (!shown) this.phaseSubject.next('failed');
      },
    });
  }

  /** A change known without asking the server again (an answer, a live event). */
  set(value: T): void {
    this.valueSubject.next(value);
  }

  /** Back to "not loaded"; an answer still on its way is ignored. */
  reset(): void {
    this.request?.unsubscribe();
    this.request = null;
    this.valueSubject.next(this.empty);
    this.phaseSubject.next('loading');
  }
}
