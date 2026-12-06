import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { AsyncPipe, DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { map, Observable, shareReplay, switchMap, tap } from 'rxjs';
import { CalendarService } from '../../../../services/calendar.service';
import { isOpenStatus } from '../../../../services/coach.service';
import { SavedSession } from '../../../../services/history.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { toDateKey } from '../calendar.utils';

export type LinkTarget = 'plan' | 'club';

interface Candidate {
  id: string;
  title: string;
  sport: string;
  when: string;
  hasTime: boolean;
}

/** Days searched on each side of the activity for something to link it to. */
const WINDOW_DAYS = 3;

/** Links a recorded activity to a pending planned workout or to a joined club session nearby. */
@Component({
  selector: 'app-calendar-link-modal',
  standalone: true,
  imports: [AsyncPipe, DatePipe, TranslatePipe, ModalShellComponent, SportIconComponent],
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

  readonly titleKey = computed(() =>
    this.target() === 'plan' ? 'CALENDAR.LINK_PLAN_TITLE' : 'CALENDAR.LINK_CLUB_TITLE',
  );
  readonly emptyKey = computed(() =>
    this.target() === 'plan' ? 'CALENDAR.LINK_PLAN_EMPTY' : 'CALENDAR.LINK_CLUB_EMPTY',
  );

  readonly selectedId = signal<string | null>(null);
  readonly linking = signal(false);

  readonly candidates$: Observable<Candidate[]> = toObservable(
    computed(() => ({ session: this.session(), target: this.target() })),
  ).pipe(
    switchMap(({ session, target }) => this.load(session, target)),
    // Preselect the closest match when there is only one; otherwise let the user choose.
    tap((list) => this.selectedId.set(list.length === 1 ? list[0].id : null)),
    // The list and the footer both read it: load once.
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  confirm(): void {
    const candidateId = this.selectedId();
    if (!candidateId || this.linking()) return;
    const sessionId = this.session().id;
    const request =
      this.target() === 'plan'
        ? this.calendar.linkSessionToSchedule(sessionId, candidateId)
        : this.calendar.linkSessionToClubSession(sessionId, candidateId);
    this.linking.set(true);
    request.subscribe({
      next: () => this.linked.emit(),
      // The error toast comes from the interceptor; stay open so the user can retry.
      error: () => this.linking.set(false),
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
