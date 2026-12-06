import { ChangeDetectionStrategy, Component, EventEmitter, inject, Output } from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import {
  AthleteCompliance,
  CoachPlanningService,
} from '../../../../services/coach-planning.service';
import {
  complianceTone,
  ComplianceTotals,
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
    totals: rosterTotals([]),
  };
}

/**
 * Roster overview for the coach: per athlete, the week's planned load and what became of it
 * (completed / skipped / missed) with a compliance percentage. Week navigation; clicking a row
 * opens the athlete.
 */
@Component({
  selector: 'app-coach-compliance-overview',
  standalone: true,
  imports: [AsyncPipe, DatePipe, TranslatePipe],
  templateUrl: './coach-compliance-overview.component.html',
  styleUrl: './coach-compliance-overview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachComplianceOverviewComponent {
  private readonly planningService = inject(CoachPlanningService);

  @Output() selectAthlete = new EventEmitter<string>();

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
