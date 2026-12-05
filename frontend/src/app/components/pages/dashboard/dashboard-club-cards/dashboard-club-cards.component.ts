import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable, combineLatest, forkJoin, of } from 'rxjs';
import { catchError, filter, map, shareReplay, startWith, switchMap, tap } from 'rxjs/operators';
import { ClubService } from '../../../../services/club.service';
import { ClubSessionService } from '../../../../services/club-session.service';
import { AuthService } from '../../../../services/auth.service';
import { ClubSummary, ClubTrainingSession } from '../../../../models/club.model';
import { DashboardCardSkeletonComponent } from '../dashboard-card-skeleton/dashboard-card-skeleton.component';
import { uiLocale } from '../../../../utils/locale.util';
import { isSameDay } from '../../../../utils/date.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

export interface ClubRow {
  club: ClubSummary;
  initials: string;
  memberCount: number | null;
  nextSession: ClubTrainingSession | null;
}

const LOOKAHEAD_DAYS = 14;

/**
 * The athlete's clubs with their next scheduled session. A skeleton while they load; hidden
 * when the athlete has no club.
 */
@Component({
  selector: 'app-dashboard-club-cards',
  standalone: true,
  imports: [IconComponent, AsyncPipe, RouterLink, TranslatePipe, DashboardCardSkeletonComponent],
  templateUrl: './dashboard-club-cards.component.html',
  styleUrl: './dashboard-club-cards.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardClubCardsComponent {
  private readonly clubService = inject(ClubService);
  private readonly clubSessionService = inject(ClubSessionService);
  private readonly translate = inject(TranslateService);

  /** Null until the clubs and their next sessions have loaded. */
  readonly rows$: Observable<ClubRow[] | null> = inject(AuthService).user$.pipe(
    filter((u) => !!u?.id),
    tap(() => this.clubService.loadUserClubs()),
    switchMap(() =>
      combineLatest([this.clubService.userClubs$, this.clubService.userClubsLoading$]),
    ),
    filter(([, loading]) => !loading),
    switchMap(([clubs]) => (clubs.length ? forkJoin(clubs.map((c) => this.row(c))) : of([]))),
    startWith(null),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private row(club: ClubSummary): Observable<ClubRow> {
    const from = new Date();
    const to = new Date(from);
    to.setDate(to.getDate() + LOOKAHEAD_DAYS);
    return this.clubSessionService
      .getSessionsForClub(club.id, from.toISOString(), to.toISOString(), 'SCHEDULED')
      .pipe(
        catchError(() => of([] as ClubTrainingSession[])),
        map((sessions) => ({
          club,
          initials: initials(club.name),
          memberCount: club.memberCount ?? null,
          nextSession:
            sessions
              .filter((s) => !s.cancelled && s.scheduledAt)
              .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''))[0] ?? null,
        })),
      );
  }

  formatNextSession(scheduledAt: string): string {
    const d = new Date(scheduledAt);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const time = d.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' });
    if (isSameDay(d, new Date())) return this.translate.instant('DASHBOARD.CLUBS_TODAY', { time });
    if (isSameDay(d, tomorrow)) return this.translate.instant('DASHBOARD.CLUBS_TOMORROW', { time });
    return `${d.toLocaleDateString(uiLocale(), { weekday: 'short' })} ${time}`;
  }
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .substring(0, 2)
    .toUpperCase();
}
