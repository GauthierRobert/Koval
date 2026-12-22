import { ChangeDetectionStrategy, Component, EventEmitter, inject, Output } from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { CoachAvatarComponent } from '../coach-avatar/coach-avatar.component';
import { ComplianceRingComponent } from '../compliance-ring/compliance-ring.component';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import {
  AthleteCompliance,
  CoachPlanningService,
} from '../../../../services/coach-planning.service';
import {
  AttentionGroup,
  complianceTone,
  ComplianceSection,
  ComplianceTotals,
  groupByAttention,
  formatHours,
  rosterTotals,
  shiftWeekKey,
  sortByAttention,
  weekStartKey,
} from './compliance.utils';
import { toDateKey } from '../../../../utils/date.utils';

export interface ComplianceView {
  loading: boolean;
  weekStart: string;
  weekEnd: string;
  rows: AthleteCompliance[];
  sections: ComplianceSection[];
  totals: ComplianceTotals;
}

function emptyView(weekStart: string, loading: boolean): ComplianceView {
  const end = new Date(weekStart + 'T00:00:00');
  end.setDate(end.getDate() + 6);
  return {
    loading,
    weekStart,
    weekEnd: toDateKey(end),
    rows: [],
    sections: [],
    totals: rosterTotals([]),
  };
}

/**
 * Roster overview for the coach: per athlete, the week's planned load and what became of it
 * (completed / skipped / missed) with a compliance percentage, grouped into "needs attention",
 * "on track" and "nothing due yet". Week navigation; clicking a row opens the athlete.
 */
@Component({
  selector: 'app-coach-compliance-overview',
  standalone: true,
  imports: [
    AsyncPipe,
    DatePipe,
    TranslatePipe,
    EmptyStateComponent,
    IconComponent,
    CoachAvatarComponent,
    ComplianceRingComponent,
  ],
  templateUrl: './coach-compliance-overview.component.html',
  styleUrl: './coach-compliance-overview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachComplianceOverviewComponent {
  private readonly planningService = inject(CoachPlanningService);

  @Output() selectAthlete = new EventEmitter<string>();
  @Output() messageAthlete = new EventEmitter<string>();

  readonly thisWeek = weekStartKey(new Date());
  private readonly weekStart$ = new BehaviorSubject<string>(this.thisWeek);

  readonly view$: Observable<ComplianceView> = this.weekStart$.pipe(
    switchMap((weekStart) =>
      this.planningService.getWeeklyCompliance(weekStart).pipe(
        map((res): ComplianceView => ({
          loading: false,
          weekStart: res.weekStart,
          weekEnd: res.weekEnd,
          rows: sortByAttention(res.athletes),
          sections: groupByAttention(res.athletes),
          totals: rosterTotals(res.athletes),
        })),
        // HTTP errors are surfaced by the error interceptor; render the empty week.
        catchError(() => of(emptyView(weekStart, false))),
        startWith(emptyView(weekStart, true)),
      ),
    ),
  );

  readonly tone = complianceTone;
  readonly hours = formatHours;
  readonly sectionTitleKey: Record<AttentionGroup, string> = {
    attention: 'COACH_PAGE.GROUP_ATTENTION',
    'on-track': 'COACH_PAGE.GROUP_ON_TRACK',
    idle: 'COACH_PAGE.GROUP_IDLE',
  };

  /** Share of the planned workouts in a state, for the stacked progress bar. */
  share(count: number, planned: number): number {
    return planned > 0 ? (count * 100) / planned : 0;
  }

  navigate(weeks: -1 | 1): void {
    this.weekStart$.next(shiftWeekKey(this.weekStart$.value, weeks));
  }

  goToThisWeek(): void {
    if (this.weekStart$.value !== this.thisWeek) this.weekStart$.next(this.thisWeek);
  }

  isThisWeek(weekStart: string): boolean {
    return weekStart === this.thisWeek;
  }
}
