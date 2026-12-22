import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Input,
  OnChanges,
  signal,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';
import { PlanService } from '../../../../services/plan.service';
import { IconComponent } from '../../../shared/icon/icon.component';
import { PlanAnalyticsPanelComponent } from '../../plans/plan-analytics-panel/plan-analytics-panel.component';
import { AthletePlanSummary, CoachService } from '../../../../services/coach.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { Loadable } from '../../../../utils/loadable.util';
import { PlanStatusTagComponent } from '../../plans/plan-status-tag/plan-status-tag.component';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';

@Component({
  selector: 'app-coach-plans-tab',
  standalone: true,
  imports: [
    EmptyStateComponent,
    LoadErrorComponent,
    CommonModule,
    IconComponent,
    PlanAnalyticsPanelComponent,
    PlanStatusTagComponent,
    RouterLink,
    TranslatePipe,
    SportIconComponent,
  ],
  templateUrl: './coach-plans-tab.component.html',
  styleUrl: './coach-plans-tab.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachPlansTabComponent implements OnChanges {
  @Input() athleteId!: string;

  private readonly coachService = inject(CoachService);

  /** The server shows a plan to whoever made it or follows it: not every plan of an athlete. */
  readonly readable$ = inject(PlanService).plans$.pipe(
    map((plans) => new Set(plans.map((plan) => plan.id))),
  );
  readonly openPlan = signal<string | null>(null);

  protected readonly loaded = new Loadable<AthletePlanSummary[]>([]);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['athleteId'] && this.athleteId) {
      this.loadPlans();
    }
  }

  loadPlans(): void {
    this.loaded.load(
      (context) => this.coachService.getAthletePlans(this.athleteId, context),
      this.athleteId,
    );
  }

  trackByPlanId(plan: AthletePlanSummary): string {
    return plan.planId;
  }
}
