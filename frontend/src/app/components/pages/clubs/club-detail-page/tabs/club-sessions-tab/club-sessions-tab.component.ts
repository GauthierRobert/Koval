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
import { SPORT_BANNER_COLORS } from '../../../../../../models/plan.model';
import { SessionCardComponent } from '../../../../../shared/session-card/session-card.component';
import {
  SessionFormModalComponent,
  SessionFormSaveEvent,
} from './session-form-modal/session-form-modal.component';
import {
  CreateSingleSessionModalComponent,
  SingleSessionCreateEvent,
} from './create-single-session-modal/create-single-session-modal.component';
import {
  CreateRecurringTemplateModalComponent,
  RecurringTemplateCreateEvent,
} from './create-recurring-template-modal/create-recurring-template-modal.component';
import { CancelSessionDialogsComponent } from './cancel-session-dialogs/cancel-session-dialogs.component';
import {
  CreateSessionMode,
  SessionsToolbarComponent,
} from './sessions-toolbar/sessions-toolbar.component';
import { EmptyStateComponent } from '../../../../../shared/empty-state/empty-state.component';
import { DAYS_OF_WEEK } from './session-form-mapper';
import { formatWeekRangeDash, toDateKey } from '../../../../../../utils/date.utils';
import {
  buildWeekDays,
  getMonday,
  getSessionsForDay,
  isSameDay,
  isToday,
  shiftWeek,
} from './club-session-calendar.utils';
import {
  confirmSessionCancellation,
  confirmSessionDeletion,
  downloadSessionGpx,
  runSessionAction,
  SessionActionCallbacks,
  shareSessionGpx,
  submitCreateRecurring,
  submitCreateSingle,
  submitEditSession,
  unlinkSessionTraining,
} from './club-sessions-tab.helpers';
import { ModalShellComponent } from '../../../../../shared/modal-shell/modal-shell.component';

/** One day of the agenda with its sessions. */
interface AgendaDay {
  day: Date;
  sessions: ClubTrainingSession[];
}

@Component({
  selector: 'app-club-sessions-tab',
  standalone: true,
  imports: [
    CommonModule,
    ModalShellComponent,
    RouterModule,
    TranslatePipe,
    SessionCardComponent,
    SessionsToolbarComponent,
    EmptyStateComponent,
    SessionFormModalComponent,
    CreateSingleSessionModalComponent,
    CreateRecurringTemplateModalComponent,
    CancelSessionDialogsComponent,
  ],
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

  sessions$ = this.clubSessionService.sessions$;
  sessionsLoading$ = this.clubSessionService.sessionsLoading$;
  readonly currentUserId = toSignal(this.authService.user$.pipe(map((u) => u?.id ?? null)), {
    initialValue: null,
  });

  readonly calendarWeekStart = signal<Date>(getMonday(new Date()));
  readonly calendarDays = signal<Date[]>([]);
  /** Day picked in the strip to narrow the agenda; null shows the whole week. */
  readonly selectedDay = signal<Date | null>(null);

  // Modal state — three independent modals
  readonly isEditModalOpen = signal(false);
  readonly isCreateSingleModalOpen = signal(false);
  readonly isCreateRecurringModalOpen = signal(false);
  readonly clubGroups = toSignal(this.clubService.groups$, { initialValue: [] as ClubGroup[] });

  // Edit state
  readonly editingSession = signal<ClubTrainingSession | null>(null);
  readonly editAllFutureMode = signal(false);

  // Edit recurring choice (this session only vs entire template)
  showEditRecurringChoice = false;
  pendingEditSession: ClubTrainingSession | null = null;

  readonly isSavingSession = signal(false);

  // Cancel session state
  readonly showCancelConfirm = signal(false);
  readonly cancelTargetSession = signal<ClubTrainingSession | null>(null);
  readonly showCancelRecurringChoice = signal(false);
  readonly pendingCancelSession = signal<ClubTrainingSession | null>(null);
  readonly cancelMode = signal<'single' | 'all'>('single');

  // Delete session state
  readonly showDeleteConfirm = signal(false);
  readonly deleteTargetSession = signal<ClubTrainingSession | null>(null);
  readonly deleteMode = signal<'single' | 'series'>('single');

  readonly allMembers = toSignal(this.clubService.allMembers$, {
    initialValue: [] as ClubMember[],
  });
  readonly coachMembers = computed(() =>
    this.allMembers().filter((m) => m.role === 'COACH' || m.role === 'ADMIN' || m.role === 'OWNER'),
  );
  expandedSessionId: string | null = null;

  readonly sports = ['CYCLING', 'RUNNING', 'SWIMMING', 'TRIATHLON', 'OTHER'];
  readonly daysOfWeek = DAYS_OF_WEEK;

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

  applyFilters(sessions: ClubTrainingSession[]): ClubTrainingSession[] {
    let filtered = sessions;

    // Group filter (only narrows recurring/scheduled with a group; OPEN sessions are always visible)
    if (!this.showOtherGroupSessions) {
      const userGroupIds = this.getUserGroupIds();
      filtered = filtered.filter(
        (s) => s.category === 'OPEN' || !s.clubGroupId || userGroupIds.has(s.clubGroupId),
      );
    }

    return filtered;
  }

  /** The "other groups" switch only matters in weeks where it changes something. */
  hasOtherGroupSessions(sessions: ClubTrainingSession[]): boolean {
    const mine = this.getUserGroupIds();
    return sessions.some(
      (s) => s.category !== 'OPEN' && !!s.clubGroupId && !mine.has(s.clubGroupId),
    );
  }

  // --- Day strip helpers ---

  /** Clicking a day narrows the agenda to it; clicking it again shows the whole week. */
  selectDay(day: Date): void {
    this.selectedDay.set(this.isSelectedDay(day) ? null : day);
  }

  isSelectedDay(day: Date): boolean {
    const selected = this.selectedDay();
    return !!selected && isSameDay(selected, day);
  }

  /** Agenda groups: the selected day (even if empty), otherwise every day that has sessions. */
  visibleDays(sessions: ClubTrainingSession[]): AgendaDay[] {
    const selected = this.selectedDay();
    const days = selected ? [selected] : this.calendarDays();
    return days
      .map((day) => ({ day, sessions: getSessionsForDay(sessions, day) }))
      .filter((g) => !!selected || g.sessions.length > 0);
  }

  /** In the running week the days already gone fold away; a picked day or another week shows as is. */
  splitAgenda(days: AgendaDay[]): {
    current: AgendaDay[];
    earlier: AgendaDay[];
    earlierCount: number;
  } {
    const fold = !this.selectedDay() && this.isCurrentWeek();
    const earlier = fold ? days.filter((d) => this.isPastDay(d.day)) : [];
    return {
      current: fold ? days.filter((d) => !this.isPastDay(d.day)) : days,
      earlier,
      earlierCount: earlier.reduce((n, d) => n + d.sessions.length, 0),
    };
  }

  dayId = toDateKey;

  countWeekSessions(sessions: ClubTrainingSession[]): number {
    return this.calendarDays().reduce((n, day) => n + getSessionsForDay(sessions, day).length, 0);
  }

  isPastDay(day: Date): boolean {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return day < today;
  }

  isCurrentWeek(): boolean {
    return this.calendarDays().some(isToday);
  }

  dotColor(session: ClubTrainingSession): string {
    return SPORT_BANNER_COLORS[session.sport ?? '']?.border ?? 'var(--accent-color)';
  }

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

  private loadCalendarSessions(): void {
    const weekStart = this.calendarWeekStart();
    const from = weekStart.toISOString();
    const to = shiftWeek(weekStart, 1).toISOString();
    this.clubSessionService.loadSessionsForRange(this.club.id, from, to);
  }

  getSessionsForDay = getSessionsForDay;
  isToday = isToday;

  formatWeekRange(): string {
    const weekStart = this.calendarWeekStart();
    return formatWeekRangeDash(weekStart, this.calendarDays()[6] ?? weekStart);
  }

  // --- Create ---

  startCreate(mode: CreateSessionMode): void {
    if (mode === 'recurring' && !this.canCreateRecurring) return;
    if (mode === 'single' && !this.canCreateSingle) return;
    this.editingSession.set(null);
    this.editAllFutureMode.set(false);
    if (mode === 'single') {
      this.isCreateSingleModalOpen.set(true);
    } else {
      this.isCreateRecurringModalOpen.set(true);
    }
  }

  closeCreateSingle(): void {
    this.isCreateSingleModalOpen.set(false);
  }

  closeCreateRecurring(): void {
    this.isCreateRecurringModalOpen.set(false);
  }

  closeEditForm(): void {
    this.isEditModalOpen.set(false);
    this.editingSession.set(null);
    this.editAllFutureMode.set(false);
  }

  openEditForm(session: ClubTrainingSession): void {
    if (session.recurringTemplateId) {
      this.pendingEditSession = session;
      this.showEditRecurringChoice = true;
      return;
    }
    this.startEditing(session, false);
  }

  editThisSessionOnly(): void {
    this.resolvePendingEdit(false);
  }
  editEntireTemplate(): void {
    this.resolvePendingEdit(true);
  }

  private resolvePendingEdit(allFuture: boolean): void {
    if (!this.pendingEditSession) return;
    const session = this.pendingEditSession;
    this.pendingEditSession = null;
    this.showEditRecurringChoice = false;
    this.startEditing(session, allFuture);
  }

  closeEditRecurringChoice(): void {
    this.showEditRecurringChoice = false;
    this.pendingEditSession = null;
  }

  private startEditing(session: ClubTrainingSession, allFuture: boolean): void {
    this.expandedSessionId = null;
    this.editingSession.set(session);
    this.editAllFutureMode.set(allFuture);
    this.isEditModalOpen.set(true);
  }

  onEditFormSaved(event: SessionFormSaveEvent): void {
    submitEditSession(
      this.clubSessionService,
      this.club.id,
      event,
      this.saveCallbacks(() => this.finishEdit()),
    );
  }

  onCreateSingleSaved(event: SingleSessionCreateEvent): void {
    submitCreateSingle(
      this.clubSessionService,
      this.club.id,
      event,
      this.canCreateRecurring,
      this.saveCallbacks(() => this.finishCreateSingle(event.form['scheduledAt'])),
    );
  }

  onCreateRecurringSaved(event: RecurringTemplateCreateEvent): void {
    submitCreateRecurring(
      this.clubSessionService,
      this.club.id,
      event,
      this.saveCallbacks(() => this.finishCreateRecurring()),
    );
  }

  private saveCallbacks(onDone: () => void) {
    return {
      setSaving: (saving: boolean) => this.isSavingSession.set(saving),
      onDone,
      reload: () => this.loadCalendarSessions(),
    };
  }

  private finishEdit(): void {
    this.editingSession.set(null);
    this.editAllFutureMode.set(false);
    this.afterModalSave(() => this.isEditModalOpen.set(false));
  }

  /** Close the form and show the day the new session was scheduled on, so it is visible. */
  private finishCreateSingle(scheduledAt?: unknown): void {
    const day = typeof scheduledAt === 'string' && scheduledAt ? new Date(scheduledAt) : null;
    if (day && !isNaN(day.getTime())) {
      const monday = getMonday(day);
      if (monday.getTime() !== this.calendarWeekStart().getTime()) this.setCalendarWeek(monday);
      this.selectedDay.set(day);
    }
    this.afterModalSave(() => this.isCreateSingleModalOpen.set(false));
  }

  private finishCreateRecurring(): void {
    this.afterModalSave(() => this.isCreateRecurringModalOpen.set(false));
  }

  private afterModalSave(closeModal: () => void): void {
    this.isSavingSession.set(false);
    closeModal();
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
    runSessionAction(
      this.clubSessionService.joinSession(this.club.id, session.id),
      this.actionCallbacks,
    );
  }

  cancelParticipation(session: ClubTrainingSession): void {
    runSessionAction(
      this.clubSessionService.cancelSession(this.club.id, session.id),
      this.actionCallbacks,
    );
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

  toggleSessionDetail(session: ClubTrainingSession): void {
    this.expandedSessionId = this.expandedSessionId === session.id ? null : session.id;
  }

  // --- Cancel session ---

  openCancelSessionModal(session: ClubTrainingSession): void {
    if (session.cancelled) {
      // Already cancelled: the only thing left to do is remove it from the agenda.
      this.deleteTargetSession.set(session);
      this.deleteMode.set('single');
      this.showDeleteConfirm.set(true);
      return;
    }
    if (session.recurringTemplateId) {
      this.pendingCancelSession.set(session);
      this.showCancelRecurringChoice.set(true);
    } else {
      this.cancelTargetSession.set(session);
      this.cancelMode.set('single');
      this.showCancelConfirm.set(true);
    }
  }

  cancelThisOnly(): void {
    this.resolvePendingCancel('single');
  }
  cancelAllFuture(): void {
    this.resolvePendingCancel('all');
  }

  private resolvePendingCancel(mode: 'single' | 'all'): void {
    const pending = this.pendingCancelSession();
    if (!pending) return;
    this.showCancelRecurringChoice.set(false);
    this.cancelTargetSession.set(pending);
    this.pendingCancelSession.set(null);
    this.cancelMode.set(mode);
    this.showCancelConfirm.set(true);
  }

  closeCancelRecurringChoice(): void {
    this.showCancelRecurringChoice.set(false);
    this.pendingCancelSession.set(null);
  }

  closeCancelSessionModal(): void {
    this.showCancelConfirm.set(false);
    this.cancelTargetSession.set(null);
    this.cancelMode.set('single');
  }

  confirmCancelSession(cancelReason: string): void {
    const target = this.cancelTargetSession();
    if (!target) return;
    confirmSessionCancellation(
      this.clubSessionService,
      this.club.id,
      target,
      this.cancelMode(),
      cancelReason,
      {
        reload: () => this.loadCalendarSessions(),
        onClose: () => this.closeCancelSessionModal(),
      },
    );
  }

  // --- Delete session ---

  /** From the single cancel dialog: delete just this session. */
  requestDeleteSingle(): void {
    const target = this.cancelTargetSession();
    if (!target) return;
    this.deleteTargetSession.set(target);
    this.deleteMode.set('single');
    this.showCancelConfirm.set(false);
    this.showDeleteConfirm.set(true);
  }

  /** From the recurring choice dialog: delete the template and all future sessions. */
  requestDeleteSeries(): void {
    const pending = this.pendingCancelSession();
    if (!pending) return;
    this.deleteTargetSession.set(pending);
    this.deleteMode.set('series');
    this.showCancelRecurringChoice.set(false);
    this.pendingCancelSession.set(null);
    this.showDeleteConfirm.set(true);
  }

  closeDeleteConfirm(): void {
    this.showDeleteConfirm.set(false);
    this.deleteTargetSession.set(null);
    this.deleteMode.set('single');
  }

  confirmDeleteSession(): void {
    const target = this.deleteTargetSession();
    if (!target) return;
    confirmSessionDeletion(this.clubSessionService, this.club.id, target, this.deleteMode(), {
      reload: () => this.loadCalendarSessions(),
      onClose: () => this.closeDeleteConfirm(),
    });
  }

  // --- Helpers ---

  private getUserGroupIds(): Set<string> {
    const currentUserId = this.currentUserId();
    if (!currentUserId) return new Set();
    return new Set(
      this.clubGroups()
        .filter((g) => g.memberIds.includes(currentUserId))
        .map((g) => g.id),
    );
  }
}
