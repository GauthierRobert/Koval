import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BehaviorSubject, map, Observable } from 'rxjs';
import { Router } from '@angular/router';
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
import { AuthService } from '../../../../../../services/auth.service';
import { TrainingService } from '../../../../../../services/training.service';
import { SPORT_BANNER_COLORS } from '../../../../../../models/plan.model';
import { SessionCardComponent } from '../../../../../shared/session-card/session-card.component';
import { uiLocale } from '../../../../../../utils/locale.util';
import { ModalShellComponent } from '../../../../../shared/modal-shell/modal-shell.component';
import {
  OpenSessionFormModalComponent,
  OpenSessionSaveEvent,
} from './open-session-form-modal/open-session-form-modal.component';

@Component({
  selector: 'app-club-open-sessions-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    ModalShellComponent,
    OpenSessionFormModalComponent,
    SessionCardComponent,
  ],
  templateUrl: './club-open-sessions-tab.component.html',
  styleUrl: './club-open-sessions-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubOpenSessionsTabComponent implements OnInit {
  @Input() club!: ClubDetail;
  @Output() createAiForSession = new EventEmitter<ClubTrainingSession>();

  private clubService = inject(ClubService);
  private clubSessionService = inject(ClubSessionService);
  private authService = inject(AuthService);
  private trainingService = inject(TrainingService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  openSessions$ = this.clubSessionService.openSessions$;
  openSessionsLoading$ = this.clubSessionService.openSessionsLoading$;
  readonly currentUserId$: Observable<string | null> = this.authService.user$.pipe(
    map((u) => u?.id ?? null),
  );
  readonly members$: Observable<ClubMember[]> = this.clubService.allMembers$;
  readonly clubGroups$: Observable<ClubGroup[]> = this.clubService.groups$;

  calendarWeekStart: Date = ClubOpenSessionsTabComponent.getMonday(new Date());
  calendarDays: Date[] = [];
  selectedDay: Date = new Date();

  readonly isSavingSession$ = new BehaviorSubject(false);

  isFormOpen = false;
  editingSession: ClubTrainingSession | null = null;

  expandedSessionId: string | null = null;

  // Cancel session state
  showCancelConfirm = false;
  cancelTargetSession: ClubTrainingSession | null = null;
  cancelReason = '';

  get canCreate(): boolean {
    return this.club?.currentMembershipStatus === 'ACTIVE';
  }

  get isCoach(): boolean {
    return isClubCoach(this.club?.currentMemberRole);
  }

  get canManage(): boolean {
    return canManageClub(this.club?.currentMemberRole);
  }

  ngOnInit(): void {
    this.buildCalendarDays();
    this.loadActivities();
  }

  // --- Week navigation ---

  prevWeek(): void {
    this.calendarWeekStart = new Date(this.calendarWeekStart.getTime() - 7 * 86400000);
    this.buildCalendarDays();
    this.loadActivities();
  }

  nextWeek(): void {
    this.calendarWeekStart = new Date(this.calendarWeekStart.getTime() + 7 * 86400000);
    this.buildCalendarDays();
    this.loadActivities();
  }

  goToday(): void {
    this.calendarWeekStart = ClubOpenSessionsTabComponent.getMonday(new Date());
    this.buildCalendarDays();
    this.loadActivities();
  }

  private buildCalendarDays(): void {
    this.calendarDays = [];
    for (let i = 0; i < 7; i++) {
      this.calendarDays.push(new Date(this.calendarWeekStart.getTime() + i * 86400000));
    }
    const today = this.calendarDays.find((d) => this.isToday(d));
    this.selectedDay = today ?? this.calendarDays[0];
  }

  loadActivities(): void {
    const from = this.calendarWeekStart.toISOString();
    const to = new Date(this.calendarWeekStart.getTime() + 7 * 86400000).toISOString();
    this.clubSessionService.loadActivities(this.club.id, from, to);
  }

  // --- Filters ---

  filterActivities(sessions: ClubTrainingSession[]): ClubTrainingSession[] {
    // Show OPEN sessions + non-recurring SCHEDULED sessions (coach single sessions)
    return sessions.filter(
      (s) => s.category === 'OPEN' || (s.category === 'SCHEDULED' && !s.recurringTemplateId),
    );
  }

  // --- Day strip helpers ---

  getSessionsForDay(sessions: ClubTrainingSession[], day: Date): ClubTrainingSession[] {
    return sessions
      .filter((s) => {
        if (!s.scheduledAt) return false;
        const d = new Date(s.scheduledAt);
        return (
          d.getFullYear() === day.getFullYear() &&
          d.getMonth() === day.getMonth() &&
          d.getDate() === day.getDate()
        );
      })
      .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''));
  }

  selectDay(day: Date): void {
    this.selectedDay = day;
    this.cdr.markForCheck();
  }

  isSelectedDay(day: Date): boolean {
    return (
      this.selectedDay.getFullYear() === day.getFullYear() &&
      this.selectedDay.getMonth() === day.getMonth() &&
      this.selectedDay.getDate() === day.getDate()
    );
  }

  dotColor(session: ClubTrainingSession): string {
    return SPORT_BANNER_COLORS[session.sport ?? '']?.border ?? '#ff9d00';
  }

  isToday(date: Date): boolean {
    const now = new Date();
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  }

  // --- Form ---

  openForm(session?: ClubTrainingSession): void {
    this.editingSession = session ?? null;
    this.isFormOpen = true;
    this.cdr.markForCheck();
  }

  closeForm(): void {
    this.isFormOpen = false;
    this.editingSession = null;
    this.cdr.markForCheck();
  }

  save({ data, gpxFile }: OpenSessionSaveEvent): void {
    const save$ = this.editingSession
      ? this.clubSessionService.updateSession(this.club.id, this.editingSession.id, data)
      : this.clubSessionService.createSession(this.club.id, data);

    this.isSavingSession$.next(true);
    save$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (session) => {
        if (gpxFile) {
          this.clubSessionService
            .uploadSessionGpx(this.club.id, session.id, gpxFile)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: () => this.afterSave(),
              error: () => this.afterSave(),
            });
        } else {
          this.afterSave();
        }
      },
      error: () => this.isSavingSession$.next(false),
    });
  }

  private afterSave(): void {
    this.isSavingSession$.next(false);
    this.closeForm();
    this.loadActivities();
  }

  // --- Card actions ---

  joinSession(session: ClubTrainingSession): void {
    this.clubSessionService
      .joinSession(this.club.id, session.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.loadActivities(), error: () => undefined });
  }

  leaveSession(session: ClubTrainingSession): void {
    this.clubSessionService
      .cancelSession(this.club.id, session.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.loadActivities(), error: () => undefined });
  }

  editSession(session: ClubTrainingSession): void {
    this.openForm(session);
  }

  onLinkTraining(session: ClubTrainingSession): void {
    this.createAiForSession.emit(session);
  }

  unlinkTraining(event: { session: ClubTrainingSession; glt: GroupLinkedTraining }): void {
    this.clubSessionService
      .unlinkTrainingFromSession(this.club.id, event.session.id, event.glt.clubGroupId || undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.loadActivities();
          this.cdr.markForCheck();
        },
        error: () => {},
      });
  }

  navigateToTraining(trainingId: string): void {
    this.router.navigate(['/trainings', trainingId]);
  }

  toggleDetail(session: ClubTrainingSession): void {
    this.expandedSessionId = this.expandedSessionId === session.id ? null : session.id;
  }

  openCancelSessionModal(session: ClubTrainingSession): void {
    this.cancelTargetSession = session;
    this.cancelReason = '';
    this.showCancelConfirm = true;
    this.cdr.markForCheck();
  }

  closeCancelSessionModal(): void {
    this.showCancelConfirm = false;
    this.cancelTargetSession = null;
    this.cancelReason = '';
  }

  confirmCancelSession(): void {
    if (!this.cancelTargetSession) return;
    this.clubSessionService
      .cancelEntireSession(
        this.club.id,
        this.cancelTargetSession.id,
        this.cancelReason || undefined,
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.closeCancelSessionModal();
          this.loadActivities();
          this.cdr.markForCheck();
        },
        error: () => {},
      });
  }

  removeGpx(): void {
    if (this.editingSession) {
      this.clubSessionService
        .deleteSessionGpx(this.club.id, this.editingSession.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: () => this.loadActivities(), error: () => undefined });
    }
  }

  // --- GPX actions ---

  downloadGpx(session: ClubTrainingSession): void {
    this.clubSessionService
      .downloadSessionGpx(this.club.id, session.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => undefined,
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = session.gpxFileName ?? 'route.gpx';
          a.click();
          URL.revokeObjectURL(url);
        },
      });
  }

  async shareGpx(session: ClubTrainingSession): Promise<void> {
    if (!navigator.share) {
      this.downloadGpx(session);
      return;
    }
    this.clubSessionService
      .downloadSessionGpx(this.club.id, session.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => undefined,
        next: async (blob) => {
          const file = new File([blob], session.gpxFileName ?? 'route.gpx', {
            type: 'application/gpx+xml',
          });
          try {
            await navigator.share({ title: session.title, files: [file] });
          } catch {
            // user cancelled share
          }
        },
      });
  }

  // --- Helpers ---
  // (HTTP errors in the handlers above are surfaced by the error interceptor.)

  weekLabel(): string {
    const end = new Date(this.calendarWeekStart.getTime() + 6 * 86400000);
    const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
    return `${this.calendarWeekStart.toLocaleDateString(uiLocale(), opts)} - ${end.toLocaleDateString(uiLocale(), opts)}`;
  }

  /** Check if user can edit/cancel this session (creator or coach/admin) */
  canEditSession(session: ClubTrainingSession, currentUserId: string | null): boolean {
    return (!!currentUserId && session.createdBy === currentUserId) || this.canManage;
  }

  private static getMonday(d: Date): Date {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1);
    date.setDate(diff);
    date.setHours(0, 0, 0, 0);
    return date;
  }
}
