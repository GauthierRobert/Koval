import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuthService } from '../../../../../../services/auth.service';
import { ClubFeedService } from '../../../../../../services/club-feed.service';
import { RaceGoal, RaceGoalService } from '../../../../../../services/race-goal.service';
import { ClubRaceGoalResponse } from '../../../../../../models/club.model';
import { ModalShellComponent } from '../../../../../shared/modal-shell/modal-shell.component';
import { EmptyStateComponent } from '../../../../../shared/empty-state/empty-state.component';
import { SportIconComponent } from '../../../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../../../utils/locale.util';
import { SeasonBoardComponent } from './season-board/season-board.component';
import { ParticipantStackComponent } from './participant-stack.component';
import {
  AddRaceGoalForm,
  AddRaceGoalModalComponent,
} from './add-race-goal-modal/add-race-goal-modal.component';
import { RaceRow, toRaceRows, toSeasonMonths } from './race-goals.utils';

import { IconComponent } from '../../../../../shared/icon/icon.component';
import {
  SegmentedComponent,
  SegmentedOption,
} from '../../../../../shared/segmented/segmented.component';

type ViewMode = 'timeline' | 'list';

/** A season runs 1 November → 31 October; races dated Jan–Oct belong to the previous November. */
function currentSeasonStartYear(now = new Date()): number {
  return now.getMonth() >= 10 ? now.getFullYear() : now.getFullYear() - 1;
}

@Component({
  selector: 'app-club-race-goals-tab',
  standalone: true,
  imports: [
    SegmentedComponent,
    IconComponent,
    CommonModule,
    RouterLink,
    TranslatePipe,
    ModalShellComponent,
    EmptyStateComponent,
    SportIconComponent,
    SeasonBoardComponent,
    ParticipantStackComponent,
    AddRaceGoalModalComponent,
  ],
  templateUrl: './club-race-goals-tab.component.html',
  styleUrl: './club-race-goals-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClubRaceGoalsTabComponent implements OnInit {
  private clubFeedService = inject(ClubFeedService);
  private raceGoalService = inject(RaceGoalService);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);

  readonly locale = uiLocale();
  readonly currentSeason = currentSeasonStartYear();
  readonly season$ = new BehaviorSubject<number>(this.currentSeason);
  readonly view$ = new BehaviorSubject<ViewMode>('timeline');
  readonly viewOptions: SegmentedOption<ViewMode>[] = [
    { value: 'timeline', label: 'CLUB_RACE_GOALS.VIEW_TIMELINE' },
    { value: 'list', label: 'CLUB_RACE_GOALS.VIEW_LIST' },
  ];
  readonly currentUserId$ = this.authService.user$.pipe(map((u) => u?.id ?? null));

  readonly loading$ = this.clubFeedService.raceGoalsLoading$;

  readonly vm$ = combineLatest([this.clubFeedService.raceGoals$, this.season$]).pipe(
    map(([goals, season]) => {
      const rows = toRaceRows(goals);
      return {
        season,
        rows,
        months: toSeasonMonths(rows, season),
        upcoming: rows.filter((r) => !r.isPast).length,
        members: new Set(goals.flatMap((g) => g.participants.map((p) => p.userId))).size,
      };
    }),
  );

  /** Race whose participant sheet is open. */
  readonly selected$ = new BehaviorSubject<RaceRow | null>(null);
  /** Race being added to the athlete's own goals. */
  readonly adding$ = new BehaviorSubject<ClubRaceGoalResponse | null>(null);
  readonly saving$ = new BehaviorSubject(false);

  ngOnInit(): void {
    this.reload();
  }

  seasonLabel(year: number): string {
    return `${year}–${String(year + 1).slice(-2)}`;
  }

  shiftSeason(delta: number): void {
    this.season$.next(this.season$.value + delta);
    this.reload();
  }

  isParticipant(goal: ClubRaceGoalResponse, userId: string | null): boolean {
    return !!userId && goal.participants.some((p) => p.userId === userId);
  }

  openAdd(goal: ClubRaceGoalResponse): void {
    this.selected$.next(null);
    this.adding$.next(goal);
  }

  confirmAdd(goal: ClubRaceGoalResponse, form: AddRaceGoalForm): void {
    if (this.saving$.value) return;
    this.saving$.next(true);
    const payload: Partial<RaceGoal> = {
      raceId: goal.raceId,
      title: goal.title,
      sport: goal.sport as RaceGoal['sport'],
      distance: goal.distance,
      location: goal.location,
      priority: form.priority,
      targetTime: form.targetTime.trim() || undefined,
      notes: form.notes.trim() || undefined,
    };
    this.raceGoalService.createGoal(payload).subscribe({
      next: () => {
        this.saving$.next(false);
        this.adding$.next(null);
        this.reload();
      },
      error: () => this.saving$.next(false),
    });
  }

  trackRow(row: RaceRow): string {
    return row.key;
  }

  private reload(): void {
    const clubId = this.route.parent?.snapshot.params['id'] ?? this.route.snapshot.params['id'];
    if (clubId) this.clubFeedService.loadRaceGoals(clubId, this.season$.value);
  }
}
