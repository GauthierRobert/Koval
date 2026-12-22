import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map, switchMap, take, withLatestFrom } from 'rxjs';
import { PlanService } from '../../../../services/plan.service';
import { RaceGoal, RaceGoalService } from '../../../../services/race-goal.service';
import { NotationImportModalComponent } from '../../../shared/notation-import-modal/notation-import-modal.component';
import { PlanImportResponse } from '../../../../models/notation.model';
import { PlanGenerationResponse } from '../../../../models/plan-generation.model';
import {
  PlanCreateChooserComponent,
  PlanCreateMode,
} from '../plan-create-chooser/plan-create-chooser.component';
import { PlanAiWizardComponent } from '../plan-ai-wizard/plan-ai-wizard.component';
import { PlanCardComponent } from '../plan-card/plan-card.component';
import { PlanCreateFormComponent } from '../plan-create-form/plan-create-form.component';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { sortPlans } from '../plan-status';

/**
 * The athlete's plans, the one being followed first. `?goalId=` (from Goals and Races) opens the
 * AI questionnaire for that goal.
 */
@Component({
  selector: 'app-plan-list-page',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    IconComponent,
    EmptyStateComponent,
    NotationImportModalComponent,
    PlanCreateChooserComponent,
    PlanAiWizardComponent,
    PlanCardComponent,
    PlanCreateFormComponent,
  ],
  templateUrl: './plan-list-page.component.html',
  styleUrl: './plan-list-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanListPageComponent implements OnInit {
  private planService = inject(PlanService);
  private goalService = inject(RaceGoalService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  plans$ = this.planService.plans$.pipe(map(sortPlans));
  loading$ = this.planService.loading$;
  activePlan$ = this.planService.activePlan$;

  showCreateForm = false;
  /** "How do you want to create your plan?" — asked before anything else. */
  showChooser = false;
  /** "Generate a plan with AI" questionnaire. */
  showAiWizard = false;
  /** Goal the questionnaire starts from, when it was opened from one. */
  wizardGoal: RaceGoal | null = null;
  /** "Plan from text" dialog. */
  showImportModal = false;
  /** The AI's plan, opened for review in the plan-from-text dialog. */
  generatedPlan: PlanGenerationResponse | null = null;

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('goalId')),
        filter((id): id is string => !!id),
        switchMap((id) =>
          this.goalService.loading$.pipe(
            filter((loading) => !loading),
            take(1),
            withLatestFrom(this.goalService.goals$),
            map(([, goals]) => goals.find((g) => g.id === id) ?? null),
          ),
        ),
        // Clean the address first: dialogs add their own history entry.
        switchMap((goal) =>
          this.router
            .navigate([], {
              relativeTo: this.route,
              queryParams: { goalId: null },
              queryParamsHandling: 'merge',
              replaceUrl: true,
            })
            .then(() => goal),
        ),
        filter((goal): goal is RaceGoal => !!goal),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((goal) => {
        this.onModeChosen('ai');
        this.wizardGoal = goal;
        this.cdr.markForCheck();
      });
  }

  onModeChosen(mode: PlanCreateMode): void {
    this.showChooser = false;
    this.showCreateForm = mode === 'manual';
    this.showAiWizard = mode === 'ai';
    this.showImportModal = mode === 'text';
    this.generatedPlan = null;
  }

  /** The AI wrote the plan: review (and fix if needed) its text before creating it. */
  onPlanGenerated(result: PlanGenerationResponse): void {
    this.closeWizard();
    this.generatedPlan = result;
    this.showImportModal = true;
  }

  closeWizard(): void {
    this.showAiWizard = false;
    this.wizardGoal = null;
  }

  closeImport(): void {
    this.showImportModal = false;
    this.generatedPlan = null;
  }

  /** A plan created from text: refresh the list and open it. */
  onPlanImported(result: PlanImportResponse): void {
    this.closeImport();
    this.planService.loadPlans();
    this.openPlan(result.planId);
  }

  openPlan(id: string): void {
    this.router.navigate(['/plans', id]);
  }
}
