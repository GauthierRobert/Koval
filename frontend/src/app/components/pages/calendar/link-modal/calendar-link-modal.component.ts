import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { map, Observable, shareReplay, Subject, switchMap, tap } from 'rxjs';
import { CalendarService } from '../../../../services/calendar.service';
import { isOpenStatus } from '../../../../services/coach.service';
import { SavedSession } from '../../../../services/history.service';
import { LoadState, loadState } from '../../../../utils/load-state.util';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { SaveErrorComponent } from '../../../shared/save-error/save-error.component';
import { DayPipe, DayTimePipe } from '../../../shared/format/when.pipes';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { toDateKey } from '../calendar.utils';
import { RovingRadiosDirective } from '../../../shared/roving-radios/roving-radios.directive';

export type LinkTarget = 'plan' | 'club';

export interface Candidate {
  id: string;
  title: string;
  sport: string;
  when: string;
  hasTime: boolean;
}

/** Days searched on each side of the activity for something to link it to. */
const WINDOW_DAYS = 3;

function daysApart(candidate: Candidate, session: SavedSession): number {
  const day = new Date(session.date).setHours(0, 0, 0, 0);
  const when = candidate.when.slice(0, 10) + 'T00:00:00';
  return Math.abs(new Date(when).getTime() - day) / 86_400_000;
}

/** Same sport first, then the nearest day: what the activity most likely was. */
export function sortByMatch(list: Candidate[], session: SavedSession): Candidate[] {
  const score = (c: Candidate): number =>
    (c.sport === session.sportType ? 0 : 100) + daysApart(c, session);
  return [...list].sort((a, b) => score(a) - score(b));
}

/** The only candidate of the activity's sport on its day, or the only candidate at all. */
export function obviousMatch(list: Candidate[], session: SavedSession): Candidate | null {
  if (list.length === 1) return list[0];
  const same = list.filter((c) => c.sport === session.sportType && daysApart(c, session) < 1);
  return same.length === 1 ? same[0] : null;
}

/** Links a recorded activity to a pending planned workout or to a joined club session nearby. */
@Component({
  selector: 'app-calendar-link-modal',
  standalone: true,
  imports: [
    RovingRadiosDirective,
    AsyncPipe,
    DayPipe,
    DayTimePipe,
    TranslatePipe,
    ModalShellComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    SaveErrorComponent,
    SportIconComponent,
  ],
  templateUrl: './calendar-link-modal.component.html',
  styleUrl: './calendar-link-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CalendarLinkModalComponent {
  readonly session = input.required<SavedSession>();
  readonly target = input.required<LinkTarget>();
  readonly closed = output<void>();
  readonly linked = output<void>();

  private readonly calendar = inject(CalendarService);
  private readonly destroyRef = inject(DestroyRef);

  readonly titleKey = computed(() =>
    this.target() === 'plan' ? 'CALENDAR.LINK_PLAN_TITLE' : 'CALENDAR.LINK_CLUB_TITLE',
  );
  readonly emptyKey = computed(() =>
    this.target() === 'plan' ? 'CALENDAR.LINK_PLAN_EMPTY' : 'CALENDAR.LINK_CLUB_EMPTY',
  );

  readonly failedKey = computed(() =>
    this.target() === 'plan' ? 'CALENDAR.LINK_PLAN_FAILED' : 'CALENDAR.LINK_CLUB_FAILED',
  );

  readonly selectedId = signal<string | null>(null);
  readonly linking = signal(false);

  /** Link was pressed without a choice. */
  readonly missing = signal(false);
  readonly saveError = signal<unknown>(null);
  readonly retry$ = new Subject<void>();

  readonly candidates$: Observable<LoadState<Candidate[]>> = toObservable(
    computed(() => ({ session: this.session(), target: this.target() })),
  ).pipe(
    switchMap(({ session, target }) =>
      loadState(
        () => this.load(session, target).pipe(map((list) => sortByMatch(list, session))),
        this.retry$,
      ),
    ),
    // Preselect the obvious match; otherwise let the user choose.
    tap(({ data }) => this.selectedId.set(obviousMatch(data ?? [], this.session())?.id ?? null)),
    // The list and the footer both read it: load once.
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  choose(id: string): void {
    this.selectedId.set(id);
    this.missing.set(false);
  }

  confirm(): void {
    const candidateId = this.selectedId();
    if (this.linking()) return;
    this.missing.set(!candidateId);
    if (!candidateId) return;
    const sessionId = this.session().id;
    const request =
      this.target() === 'plan'
        ? this.calendar.linkSessionToSchedule(sessionId, candidateId)
        : this.calendar.linkSessionToClubSession(sessionId, candidateId);
    this.linking.set(true);
    this.saveError.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.linked.emit(),
      error: (error) => {
        this.linking.set(false);
        this.saveError.set(error);
      },
    });
  }

  private load(session: SavedSession, target: LinkTarget): Observable<Candidate[]> {
    const day = new Date(session.date);
    const from = new Date(day);
    from.setDate(day.getDate() - WINDOW_DAYS);
    const to = new Date(day);
    to.setDate(day.getDate() + WINDOW_DAYS);
    const [start, end] = [toDateKey(from), toDateKey(to)];

    if (target === 'plan') {
      return this.calendar.getMySchedule(start, end).pipe(
        map((list) =>
          list
            .filter((w) => isOpenStatus(w.status) && !w.sessionId)
            .map((w) => ({
              id: w.id,
              title: w.trainingTitle || w.title || '',
              sport: w.sportType,
              when: w.scheduledDate,
              hasTime: false,
            })),
        ),
      );
    }
    return this.calendar.getClubSessionsForCalendar(start, end).pipe(
      map((list) =>
        list
          .filter((s) => s.joined && !s.cancelled)
          .map((s) => ({
            id: s.id,
            title: `${s.clubName} · ${s.title}`,
            sport: s.sport ?? 'CYCLING',
            when: s.scheduledAt,
            hasTime: true,
          })),
      ),
    );
  }
}
