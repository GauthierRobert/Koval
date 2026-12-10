import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, defer, of } from 'rxjs';
import { catchError, filter, map, startWith, switchMap, take } from 'rxjs/operators';
import { AuthService } from '../../../../services/auth.service';
import { CalendarService } from '../../../../services/calendar.service';
import { RaceGoalService } from '../../../../services/race-goal.service';
import { ShellUiService } from '../../../../services/shell-ui.service';
import { TrainingService } from '../../../../services/training.service';
import { toDateKey } from '../../../../utils/date.utils';
import {
  buildGettingStartedSteps,
  GettingStartedStep,
  shouldShowGettingStarted,
} from './getting-started.utils';

import { IconComponent } from '../../../shared/icon/icon.component';

const DISMISSED_KEY = 'koval.dashboard.gettingStartedDismissed';
const DAY_MS = 86_400_000;

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * "Get started" checklist for new accounts. Self-contained: it derives each step from
 * the account's real data and hides itself once most steps are done or it is dismissed.
 */
@Component({
  selector: 'app-dashboard-getting-started',
  standalone: true,
  imports: [IconComponent, AsyncPipe, RouterLink, TranslatePipe],
  templateUrl: './dashboard-getting-started.component.html',
  styleUrl: './dashboard-getting-started.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardGettingStartedComponent {
  private readonly authService = inject(AuthService);
  private readonly trainingService = inject(TrainingService);
  private readonly calendarService = inject(CalendarService);
  private readonly raceGoalService = inject(RaceGoalService);
  private readonly shell = inject(ShellUiService);

  private readonly dismissedSubject = new BehaviorSubject<boolean>(readDismissed());

  private readonly user$ = this.authService.user$.pipe(filter((u) => !!u));

  private readonly workoutCount$ = this.user$.pipe(
    take(1),
    switchMap(() => defer(() => this.trainingService.loadTrainings())),
    switchMap(() => this.trainingService.trainings$),
    map((list) => list.length),
    catchError(() => of(0)),
  );

  private readonly scheduledCount$ = this.user$.pipe(
    take(1),
    switchMap(() => {
      const now = Date.now();
      return this.calendarService.getMySchedule(
        toDateKey(new Date(now - 30 * DAY_MS)),
        toDateKey(new Date(now + 60 * DAY_MS)),
      );
    }),
    map((list) => list.length),
    catchError(() => of(0)),
  );

  /** Race goals once their first load has settled (the list starts empty before that). */
  private readonly goals$ = this.raceGoalService.loading$.pipe(
    filter((loading) => !loading),
    take(1),
    switchMap(() => this.raceGoalService.goals$),
  );

  /**
   * Null until every source answered, so the card never flashes for complete accounts. Nothing
   * is fetched once the card was dismissed or completed: both are remembered in localStorage.
   */
  readonly steps$ = this.dismissedSubject.pipe(
    switchMap((dismissed) =>
      dismissed
        ? of(null)
        : combineLatest([this.user$, this.workoutCount$, this.scheduledCount$, this.goals$]).pipe(
            map(([user, workoutCount, scheduledCount, goals]) => {
              const steps = buildGettingStartedSteps({
                user,
                workoutCount,
                scheduledCount,
                goalCount: goals.length,
              });
              if (shouldShowGettingStarted(steps)) return steps;
              this.remember();
              return null;
            }),
          ),
    ),
    startWith(null),
  );

  doneCount(steps: GettingStartedStep[]): number {
    return steps.filter((s) => s.done).length;
  }

  onStepAction(step: GettingStartedStep): void {
    if (step.id === 'connect') this.shell.requestConnectedApps();
  }

  dismiss(): void {
    this.dismissedSubject.next(true);
    this.remember();
  }

  private remember(): void {
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      /* storage unavailable — dismissal lasts for this session only */
    }
  }
}
