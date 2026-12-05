import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { AsyncPipe, DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { map, Observable, switchMap } from 'rxjs';
import { CalendarService } from '../../../../services/calendar.service';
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

  readonly candidates$: Observable<Candidate[]> = toObservable(
    computed(() => ({ session: this.session(), target: this.target() })),
  ).pipe(switchMap(({ session, target }) => this.load(session, target)));

  pick(candidate: Candidate): void {
    const sessionId = this.session().id;
    const request =
      this.target() === 'plan'
        ? this.calendar.linkSessionToSchedule(sessionId, candidate.id)
        : this.calendar.linkSessionToClubSession(sessionId, candidate.id);
    request.subscribe(() => this.linked.emit());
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
            .filter((w) => w.status === 'PENDING' && !w.sessionId)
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
