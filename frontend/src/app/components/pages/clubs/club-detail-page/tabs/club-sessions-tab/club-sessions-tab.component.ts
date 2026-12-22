import {
  ChangeDetectionStrategy,
  Component,
  computed,
  EventEmitter,
  inject,
  Input,
  OnInit,
  Output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

import { Router, RouterModule } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  canManageClub,
  ClubDetail,
  ClubGroup,
  ClubMember,
  ClubService,
  ClubTrainingSession,
  GroupLinkedTraining,
  isClubCoach,
} from '../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../services/club-session.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { uiLocale } from '../../../../../../utils/locale.util';
import { AuthService } from '../../../../../../services/auth.service';
import { SessionCardComponent } from '../../../../../shared/session-card/session-card.component';
import { SessionParticipation } from './session-participation.service';
import { SessionEditorComponent } from './session-editor/session-editor.component';
import { CancelSessionDialogsComponent } from './cancel-session-dialogs/cancel-session-dialogs.component';
import { SessionsToolbarComponent } from './sessions-toolbar/sessions-toolbar.component';
import { EmptyStateComponent } from '../../../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../../../shared/load-error/load-error.component';
import { formatDayHeader, toDateKey } from '../../../../../../utils/date.utils';
import { WeekRangePipe } from '../../../../../shared/format/when.pipes';
import { buildWeekDays, getMonday, isToday, shiftWeek } from './club-session-calendar.utils';
import {
  downloadSessionGpx,
  SessionActionCallbacks,
  shareSessionGpx,
  unlinkSessionTraining,
} from './club-sessions-tab.helpers';
import { DayStripComponent } from './day-strip/day-strip.component';
import {
  AgendaDay,
  agendaDays,
  coachesOf,
  countSessions,
  groupIdsOf,
  isOtherGroupSession,
  isRunningWeek,
  splitAgenda,
} from './session-agenda.util';

@Component({
  selector: 'app-club-sessions-tab',
  standalone: true,
  imports: [
    CommonModule,
    DayStripComponent,
    SessionEditorComponent,
    WeekRangePipe,
    RouterModule,
    TranslatePipe,
    SessionCardComponent,
    SessionsToolbarComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    CancelSessionDialogsComponent,
  ],
  providers: [SessionParticipation],
  templateUrl: './club-sessions-tab.component.html',
  styleUrl: './club-sessions-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubSessionsTabComponent implements OnInit {
  @Input() club!: ClubDetail;
  @Output() createAiForSession = new EventEmitter<ClubTrainingSession>();

  private clubService = inject(ClubService);
  private clubSessionService = inject(ClubSessionService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private translate = inject(TranslateService);
  private toasts = inject(ErrorToastService);
  readonly participation = inject(SessionParticipation);

  sessions$ = this.clubSessionService.sessions$;
  sessionsLoading$ = this.clubSessionService.sessionsLoading$;
  sessionsFailed$ = this.clubSessionService.sessionsFailed$;
  readonly currentUserId = toSignal(this.authService.user$.pipe(map((u) => u?.id ?? null)), {
    initialValue: null,
  });

  readonly calendarWeekStart = signal<Date>(getMonday(new Date()));
  readonly calendarDays = signal<Date[]>([]);
  /** Day picked in the strip to narrow the agenda; null shows the whole week. */
  readonly selectedDay = signal<Date | null>(null);

  readonly clubGroups = toSignal(this.clubService.groups$, { initialValue: [] as ClubGroup[] });

  readonly allMembers = toSignal(this.clubService.allMembers$, {
    initialValue: [] as ClubMember[],
  });
  readonly coachMembers = computed(() => coachesOf(this.allMembers()));

  private readonly myGroupIds = computed(() => groupIdsOf(this.clubGroups(), this.currentUserId()));

  private static readonly SHOW_OTHER_GROUPS_KEY = 'club-sessions-show-other-groups';
  showOtherGroupSessions =
    localStorage.getItem(ClubSessionsTabComponent.SHOW_OTHER_GROUPS_KEY) !== 'false';

  ngOnInit(): void {
    this.buildCalendarDays();
    if (this.club) {
      this.clubSessionService.loadRecurringTemplates(this.club.id);
      this.loadCalendarSessions();
      this.clubService.loadGroups(this.club.id);
    }
  }

  /** Members can propose single sessions */
  get canCreateSingle(): boolean {
    return this.club?.currentMembershipStatus === 'ACTIVE';
  }

  /** Only coaches/admins/owners can create recurring weekly templates */
  get canCreateRecurring(): boolean {
    return canManageClub(this.club?.currentMemberRole);
  }

  get isCoach(): boolean {
    return isClubCoach(this.club?.currentMemberRole);
  }

  canEditSession(session: ClubTrainingSession): boolean {
    const currentUserId = this.currentUserId();
    return (!!currentUserId && session.createdBy === currentUserId) || this.canCreateRecurring;
  }

  // --- Filters ---

  toggleShowOtherGroupSessions(): void {
    this.showOtherGroupSessions = !this.showOtherGroupSessions;
    localStorage.setItem(
      ClubSessionsTabComponent.SHOW_OTHER_GROUPS_KEY,
      String(this.showOtherGroupSessions),
    );
  }

  /** The group filter only hides sessions meant for groups the user is not in. */
  applyFilters(sessions: ClubTrainingSession[]): ClubTrainingSession[] {
    if (this.showOtherGroupSessions) return sessions;
    return sessions.filter((s) => !isOtherGroupSession(s, this.myGroupIds()));
  }

  /** The "other groups" switch only matters in weeks where it changes something. */
  hasOtherGroupSessions(sessions: ClubTrainingSession[]): boolean {
    return sessions.some((s) => isOtherGroupSession(s, this.myGroupIds()));
  }

  // --- Agenda ---

  visibleDays(sessions: ClubTrainingSession[]): AgendaDay[] {
    return agendaDays(sessions, this.calendarDays(), this.selectedDay());
  }

  countWeekSessions(sessions: ClubTrainingSession[]): number {
    return countSessions(sessions, this.calendarDays());
  }

  readonly isCurrentWeek = computed(() => isRunningWeek(this.calendarDays()));
  readonly splitAgenda = splitAgenda;
  readonly dayId = toDateKey;
  readonly dayHeader = formatDayHeader;
  readonly isToday = isToday;

  // --- Calendar navigation ---

  prevWeek(): void {
    this.setCalendarWeek(shiftWeek(this.calendarWeekStart(), -1));
  }
  nextWeek(): void {
    this.setCalendarWeek(shiftWeek(this.calendarWeekStart(), 1));
  }
  goToday(): void {
    this.setCalendarWeek(getMonday(new Date()));
  }

  private setCalendarWeek(weekStart: Date): void {
    this.calendarWeekStart.set(weekStart);
    this.buildCalendarDays();
    this.loadCalendarSessions();
  }

  private buildCalendarDays(): void {
    this.calendarDays.set(buildWeekDays(this.calendarWeekStart()));
    this.selectedDay.set(null);
  }

  loadCalendarSessions(): void {
    const weekStart = this.calendarWeekStart();
    const from = weekStart.toISOString();
    const to = shiftWeek(weekStart, 1).toISOString();
    this.clubSessionService.loadSessionsForRange(this.club.id, from, to);
  }

  /** Reloads the week; `day` is where the saved session now is, so that it is on screen. */
  onSessionSaved(day: Date | null): void {
    if (day) {
      const monday = getMonday(day);
      if (monday.getTime() !== this.calendarWeekStart().getTime()) this.setCalendarWeek(monday);
      this.selectedDay.set(day);
    }
    this.loadCalendarSessions();
  }

  // --- GPX actions ---

  downloadGpx(session: ClubTrainingSession): void {
    downloadSessionGpx(this.clubSessionService, this.club.id, session);
  }

  shareGpx(session: ClubTrainingSession): Promise<void> {
    return shareSessionGpx(this.clubSessionService, this.club.id, session);
  }

  // --- Session actions ---

  joinSession(session: ClubTrainingSession): void {
    this.participation.join(this.club.id, session, () => this.loadCalendarSessions());
  }

  leaveSession(session: ClubTrainingSession): void {
    void this.participation.leave(this.club.id, session, () => this.loadCalendarSessions());
  }

  /** The copy lands a week later, so tell the coach where it went and offer to go there. */
  duplicateSession(session: ClubTrainingSession): void {
    this.clubSessionService.duplicateSession(this.club.id, session.id).subscribe({
      next: (copy) => {
        this.loadCalendarSessions();
        const day = copy?.scheduledAt ? new Date(copy.scheduledAt) : null;
        if (!day) return;
        const date = day.toLocaleDateString(uiLocale(), {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        });
        this.toasts.showWithAction(
          this.translate.instant('CLUB_SESSIONS.DUPLICATED_TOAST', { title: copy.title, date }),
          {
            label: this.translate.instant('CLUB_SESSIONS.DUPLICATED_SHOW'),
            onClick: () => this.setCalendarWeek(getMonday(day)),
          },
        );
      },
      error: () => undefined,
    });
  }

  onAiCreateForSession(session: ClubTrainingSession): void {
    this.createAiForSession.emit(session);
  }

  navigateToTraining(trainingId: string): void {
    this.router.navigate(['/trainings', trainingId]);
  }

  unlinkTraining(session: ClubTrainingSession, glt: GroupLinkedTraining): void {
    unlinkSessionTraining(
      this.clubSessionService,
      this.club.id,
      session,
      glt,
      this.actionCallbacks,
    );
  }

  private get actionCallbacks(): SessionActionCallbacks {
    return { reload: () => this.loadCalendarSessions() };
  }
}
