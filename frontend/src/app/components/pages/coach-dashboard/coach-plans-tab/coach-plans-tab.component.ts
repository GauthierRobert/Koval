import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Input,
  OnChanges,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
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
    PlanStatusTagComponent,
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
  private readonly router = inject(Router);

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

  adherencePercent(plan: AthletePlanSummary): number | null {
    if (!plan.analytics || plan.analytics.totalTargetTss <= 0) return null;
    return plan.analytics.overallAdherencePercent;
  }

  openPlan(plan: AthletePlanSummary): void {
    this.router.navigate(['/plans', plan.planId]);
  }

  trackByPlanId(plan: AthletePlanSummary): string {
    return plan.planId;
  }
}
