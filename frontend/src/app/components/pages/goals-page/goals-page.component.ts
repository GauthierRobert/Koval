import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  EMPTY,
  filter,
  map,
  shareReplay,
  switchMap,
  withLatestFrom,
} from 'rxjs';
import { goalDate, RaceGoal, RaceGoalService } from '../../../services/race-goal.service';
import { Race, RaceService } from '../../../services/race.service';
import { PlanService } from '../../../services/plan.service';
import { SegmentedComponent, SegmentedOption } from '../../shared/segmented/segmented.component';
import { SkeletonComponent } from '../../shared/skeleton/skeleton.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import {
  buildGoalViews,
  buildSeason,
  GOAL_PRIORITIES,
  GoalPriority,
  groupByMonth,
  planForGoal,
} from './goal-utils';
import { GoalFocusCardComponent } from './goal-focus-card/goal-focus-card.component';
import { GoalListComponent } from './goal-list/goal-list.component';
import { GoalHistoryComponent } from './goal-history/goal-history.component';
import { GoalDetailModalComponent } from './goal-detail-modal/goal-detail-modal.component';
import { GoalFormModalComponent } from './goal-form-modal/goal-form-modal.component';
import { GoalSeasonComponent } from './goal-season/goal-season.component';

import { IconComponent } from '../../shared/icon/icon.component';
import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';

export type GoalsView = 'list' | 'season';

/** What the form modal edits: an existing goal, or a new one (optionally for a chosen race). */
export interface GoalFormState {
  goal: RaceGoal | null;
  race: Race | null;
}

const VIEW_STORAGE_KEY = 'koval.goals.view';

@Component({
  selector: 'app-goals-page',
  standalone: true,
  imports: [
    KeepFocusDirective,
    IconComponent,
    AsyncPipe,
    TranslatePipe,
    SkeletonComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    SegmentedComponent,
    GoalFocusCardComponent,
    GoalListComponent,
    GoalHistoryComponent,
    GoalDetailModalComponent,
    GoalFormModalComponent,
    GoalSeasonComponent,
  ],
  templateUrl: './goals-page.component.html',
  styleUrl: './goals-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalsPageComponent implements OnInit {
  private readonly raceGoalService = inject(RaceGoalService);
  private readonly raceService = inject(RaceService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly priorities = GOAL_PRIORITIES;
  readonly views: SegmentedOption<GoalsView>[] = [
    { value: 'list', label: 'GOALS.VIEW_LIST' },
    { value: 'season', label: 'GOALS.VIEW_SEASON' },
  ];
  /** What the page can say: a refresh keeps the goals already on screen. */
  readonly status$ = combineLatest([
    this.raceGoalService.loading$,
    this.raceGoalService.goalsFailed$,
    this.raceGoalService.goals$,
  ]).pipe(
    map(([loading, failed, goals]) => {
      if (goals.length > 0) return 'ready';
      return loading ? 'loading' : failed ? 'failed' : 'ready';
    }),
  );
  /** Tries again; also for the race of `?raceId=`, which failed with the rest. */
  private readonly retry$ = new BehaviorSubject<void>(undefined);
  readonly priorityFilter$ = new BehaviorSubject<GoalPriority | null>(null);
  readonly view$ = new BehaviorSubject<GoalsView>(this.readStoredView());
  readonly form$ = new BehaviorSubject<GoalFormState | null>(null);

  /** Goal open over the page: picked in the list, or just created. */
  readonly opened$ = new BehaviorSubject<{ id: string; justSaved: boolean } | null>(null);

  private readonly planService = inject(PlanService);
  /** Null while it is not known which plans there are: then no plan is suggested either. */
  private readonly plans$ = combineLatest([
    this.planService.plans$,
    this.planService.plansStatus$,
  ]).pipe(map(([plans, status]) => (status === 'ready' ? plans : null)));
  private readonly views$ = this.raceGoalService.goals$.pipe(
    map((goals) => buildGoalViews(goals)),
    shareReplay({ bufferSize: 1, refCount: true }),
  );
  readonly hasMainGoal$ = this.views$.pipe(
    map((views) => views.some((v) => v.upcoming && v.goal.priority === 'A')),
  );
  readonly detail$ = combineLatest([this.opened$, this.views$, this.plans$]).pipe(
    map(([opened, views, plans]) => {
      const view = opened && views.find((v) => v.goal.id === opened.id);
      return view
        ? { view, planId: planForGoal(view.goal, plans), justSaved: opened.justSaved }
        : null;
    }),
  );

  readonly vm$ = combineLatest([this.views$, this.priorityFilter$, this.view$, this.plans$]).pipe(
    map(([views, priority, view, plans]) => {
      const primary = views.find((v) => v.isPrimary) ?? null;
      const upcoming = views.filter((v) => v.upcoming);
      const shown = priority ? upcoming.filter((v) => v.goal.priority === priority) : upcoming;
      const counts: Record<GoalPriority, number> = { A: 0, B: 0, C: 0 };
      upcoming.forEach((v) => counts[v.goal.priority]++);
      return {
        total: views.length,
        primary,
        planId: primary ? planForGoal(primary.goal, plans) : null,
        upcomingCount: upcoming.length,
        counts,
        groups: groupByMonth(shown),
        past: views.filter((v) => !v.upcoming),
        season: buildSeason(priority ? views.filter((v) => v.goal.priority === priority) : views),
        priority,
        view,
      };
    }),
  );

  ngOnInit(): void {
    // `/goals?raceId=…` (from the race catalog) opens the form with that race preselected.
    combineLatest([this.route.queryParamMap, this.retry$])
      .pipe(
        map(([params]) => params.get('raceId')),
        filter((raceId): raceId is string => !!raceId),
        // The error toast says why; the address keeps the race for "Try again".
        switchMap((raceId) => this.raceService.getRace(raceId).pipe(catchError(() => EMPTY))),
        withLatestFrom(this.raceGoalService.goals$),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([race, goals]) => {
        const existing = goals.find((g) => g.raceId === race.id);
        if (existing) this.openExisting(existing);
        else this.form$.next({ goal: null, race });
        this.router.navigate([], { replaceUrl: true });
      });
  }

  retry(): void {
    this.raceGoalService.loadGoals();
    this.retry$.next();
  }

  /** The race is already a goal: show that goal instead of a second one the server refuses. */
  openExisting(goal: RaceGoal): void {
    this.form$.next(null);
    this.opened$.next({ id: goal.id, justSaved: false });
  }

  openCreate(): void {
    this.form$.next({ goal: null, race: null });
  }

  /** A goal without a date goes straight to its form: the date is what it lacks. */
  open(goal: RaceGoal): void {
    if (goalDate(goal)) this.opened$.next({ id: goal.id, justSaved: false });
    else this.openEdit(goal);
  }

  /** The saved goal opens with its next step, instead of disappearing into the list. */
  onSaved(goal: RaceGoal): void {
    this.form$.next(null);
    this.opened$.next({ id: goal.id, justSaved: true });
  }

  openEdit(goal: RaceGoal): void {
    this.opened$.next(null);
    this.form$.next({ goal, race: goal.race ?? null });
  }

  togglePriority(priority: GoalPriority): void {
    this.priorityFilter$.next(this.priorityFilter$.value === priority ? null : priority);
  }

  setView(view: GoalsView): void {
    this.view$.next(view);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      /* storage unavailable: the choice just isn't remembered */
    }
  }

  private readStoredView(): GoalsView {
    try {
      return localStorage.getItem(VIEW_STORAGE_KEY) === 'season' ? 'season' : 'list';
    } catch {
      return 'list';
    }
  }
}
