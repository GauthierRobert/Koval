import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, take } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, User } from '../../../services/auth.service';
import { TrainingService } from '../../../services/training.service';
import { Training } from '../../../models/training.model';
import { SessionData } from '../../../models/session-types.model';
import { TrainingActionModalComponent } from '../../shared/training-action-modal/training-action-modal.component';
import { InviteCodeModalComponent } from '../../shared/invite-code-modal/invite-code-modal.component';
import { ShareTrainingModalComponent } from '../../shared/share-training-modal/share-training-modal.component';
import { DirectMessageModalComponent } from '../../shared/direct-message-modal/direct-message-modal.component';
import { CoachPmcTabComponent } from './coach-pmc-tab/coach-pmc-tab.component';
import { CoachEmptyRosterComponent } from './coach-empty-roster/coach-empty-roster.component';
import { AthleteZonesComponent } from './athlete-zones/athlete-zones.component';
import { AthleteListSidebarComponent } from './athlete-list-sidebar/athlete-list-sidebar.component';
import { CoachPerformanceTabComponent } from './coach-performance-tab/coach-performance-tab.component';
import { CoachGoalsTabComponent } from './coach-goals-tab/coach-goals-tab.component';
import { CoachHistoryTabComponent } from './coach-history-tab/coach-history-tab.component';
import { CoachPlansTabComponent } from './coach-plans-tab/coach-plans-tab.component';
import { CoachContextTabComponent } from './coach-context-tab/coach-context-tab.component';
import { CoachAlignmentTabComponent } from './coach-alignment-tab/coach-alignment-tab.component';
import { CoachEffectivenessTabComponent } from './coach-effectiveness-tab/coach-effectiveness-tab.component';
import { CoachNotesTabComponent } from './coach-notes-tab/coach-notes-tab.component';
import { CoachComplianceOverviewComponent } from './coach-compliance-overview/coach-compliance-overview.component';
import { CopyWeekModalComponent } from './copy-week-modal/copy-week-modal.component';
import { AssignGroupModalComponent } from './assign-group-modal/assign-group-modal.component';
import { CoachRosterStore } from './coach-roster.store';
import { CoachAthleteDetailStore } from './coach-athlete-detail.store';
import { COACH_TABS, CoachTab } from './coach-dashboard-tabs';

/**
 * Coach roster page: athlete sidebar, the selected athlete's tabs, and the
 * dialogs launched from it. Data lives in the two component-scoped stores;
 * this class keeps routing and the dialog state.
 */
@Component({
  selector: 'app-coach-dashboard',
  standalone: true,
  imports: [
    CoachEmptyRosterComponent,
    AsyncPipe,
    TranslatePipe,
    TrainingActionModalComponent,
    InviteCodeModalComponent,
    ShareTrainingModalComponent,
    DirectMessageModalComponent,
    AthleteZonesComponent,
    AthleteListSidebarComponent,
    CoachPerformanceTabComponent,
    CoachGoalsTabComponent,
    CoachHistoryTabComponent,
    CoachPlansTabComponent,
    CoachContextTabComponent,
    CoachAlignmentTabComponent,
    CoachEffectivenessTabComponent,
    CoachNotesTabComponent,
    CoachComplianceOverviewComponent,
    CopyWeekModalComponent,
    AssignGroupModalComponent,
    CoachPmcTabComponent,
  ],
  providers: [CoachRosterStore, CoachAthleteDetailStore],
  templateUrl: './coach-dashboard.component.html',
  styleUrl: './coach-dashboard.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachDashboardComponent implements OnInit {
  readonly roster = inject(CoachRosterStore);
  readonly detail = inject(CoachAthleteDetailStore);
  private readonly authService = inject(AuthService);
  private readonly trainingService = inject(TrainingService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly tabs = COACH_TABS;
  activeTab: CoachTab = 'performance';
  readonly emptyIds: ReadonlySet<string> = new Set();

  bulkAssignAthletes: User[] = [];
  isScheduleModalOpen = false;
  isInviteCodeModalOpen = false;
  isShareModalOpen = false;
  isMessageModalOpen = false;
  isCopyWeekOpen = false;
  isAssignGroupOpen = false;
  trainingToShare: Training | null = null;

  coachTrainings$: Observable<Training[]> = this.trainingService.trainings$;

  ngOnInit(): void {
    this.authService.user$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((u) => {
      if (!u) return;
      // A notification click lands here with ?athleteId= : open that athlete.
      this.roster.loadAthletes((athletes) => {
        const athleteId = this.route.snapshot.queryParamMap.get('athleteId');
        const athlete = athleteId ? athletes.find((a) => a.id === athleteId) : undefined;
        if (athlete) this.selectAthlete(athlete);
      });
      this.roster.loadGroups();
      this.roster.loadClubRoles();
    });
    this.trainingService.loadTrainings();
  }

  selectAthlete(athlete: User): void {
    this.detail.select(athlete);
  }

  /** From the compliance overview: open the athlete the coach clicked. */
  selectAthleteById(athleteId: string): void {
    const athlete = this.roster.findAthlete(athleteId);
    if (athlete) this.selectAthlete(athlete);
  }

  removeTag(athlete: User | null, tag: string): void {
    if (athlete) this.roster.removeGroup(athlete, tag);
  }

  viewAthletePmc(athleteId: string): void {
    this.router.navigate(['/pmc'], { queryParams: { athleteId } });
  }

  addAthlete(): void {
    this.isInviteCodeModalOpen = true;
  }

  onCodeGenerated(): void {
    this.roster.loadGroups();
  }

  openShareModal(): void {
    this.coachTrainings$.pipe(take(1)).subscribe((trainings) => {
      if (trainings.length > 0) {
        this.trainingToShare = trainings[0];
        this.isShareModalOpen = true;
      }
    });
  }

  assignWorkout(): void {
    if (!this.detail.selectedAthlete) return;
    this.bulkAssignAthletes = [];
    this.isScheduleModalOpen = true;
  }

  bulkAssign(): void {
    const athletes = this.roster.multiSelectedAthletes();
    if (athletes.length === 0) return;
    this.bulkAssignAthletes = athletes;
    this.isScheduleModalOpen = true;
  }

  onScheduled(): void {
    this.isScheduleModalOpen = false;
    if (this.bulkAssignAthletes.length > 0) {
      this.bulkAssignAthletes = [];
      this.roster.exitMultiSelect();
    }
    this.detail.reloadSchedule();
  }

  /** Copies and group assignments may land in the displayed week: refresh it. */
  onBulkScheduled(): void {
    this.isAssignGroupOpen = false;
    this.detail.reloadSchedule();
  }

  openSessionAnalysis(session: SessionData): void {
    this.detail.openSession(session);
  }
}
