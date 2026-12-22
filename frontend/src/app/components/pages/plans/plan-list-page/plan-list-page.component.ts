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
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { filter, map, switchMap, take, withLatestFrom } from 'rxjs';
import { PlanService } from '../../../../services/plan.service';
import { RaceGoal, RaceGoalService } from '../../../../services/race-goal.service';
import { NotationImportModalComponent } from '../../../shared/notation-import-modal/notation-import-modal.component';
import { PlanImportResponse } from '../../../../models/notation.model';
import {
  PlanCreateChooserComponent,
  PlanCreateMode,
} from '../plan-create-chooser/plan-create-chooser.component';
import { PlanAiDraftService } from '../plan-ai-draft.service';
import { PlanAiWizardComponent } from '../plan-ai-wizard/plan-ai-wizard.component';
import { PlanCardComponent } from '../plan-card/plan-card.component';
import { PlanCreateFormComponent } from '../plan-create-form/plan-create-form.component';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { EmptyStateComponent } from '../../../shared/empty-state/empty-state.component';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { IconComponent } from '../../../shared/icon/icon.component';
import { sortPlans } from '../plan-status';
import { KeepFocusDirective } from '../../../shared/keep-focus/keep-focus.directive';

/**
 * The athlete's plans, the one being followed first. `?goalId=` (from Goals and Races) opens the
 * AI questionnaire for that goal.
 */
@Component({
  selector: 'app-plan-list-page',
  standalone: true,
  imports: [
    KeepFocusDirective,
    AsyncPipe,
    TranslatePipe,
    IconComponent,
    EmptyStateComponent,
    LoadErrorComponent,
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
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);
  private draft = inject(PlanAiDraftService);

  plans$ = this.planService.plans$.pipe(map(sortPlans));
  readonly status$ = this.planService.plansStatus$;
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
  /** The AI's plan, not created yet: kept until the athlete creates or discards it. */
  readonly generatedPlan = this.draft.generated;
  /** The plan-from-text dialog is reviewing {@link generatedPlan}. */
  reviewing = false;

  ngOnInit(): void {
    this.draft.load();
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
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((goal) => {
        // Without the goal (deleted, or goals not loaded) the questionnaire asks for one.
        this.onModeChosen('ai');
        this.wizardGoal = goal;
        this.cdr.markForCheck();
      });
  }

  retry(): void {
    this.planService.loadPlans();
    this.planService.loadActivePlan();
  }

  onModeChosen(mode: PlanCreateMode): void {
    this.showChooser = false;
    this.showCreateForm = mode === 'manual';
    this.showAiWizard = mode === 'ai';
    this.showImportModal = mode === 'text';
    this.reviewing = false;
  }

  /** The AI wrote the plan: look at it (and fix it if needed) before creating it. */
  review(): void {
    this.closeWizard();
    this.reviewing = true;
    this.showImportModal = true;
  }

  onReviewEdited(text: string): void {
    if (this.reviewing) this.draft.editGenerated(text);
  }

  async discardGenerated(): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('PLANS.DRAFT_AI_CONFIRM'),
      confirmLabel: this.translate.instant('PLANS.DRAFT_AI_DISCARD'),
      danger: true,
    });
    if (confirmed) this.draft.forgetGenerated();
  }

  closeWizard(): void {
    this.showAiWizard = false;
    this.wizardGoal = null;
  }

  closeImport(): void {
    this.showImportModal = false;
    this.reviewing = false;
  }

  /** A plan created from text: refresh the list and open it. */
  onPlanImported(result: PlanImportResponse): void {
    if (this.reviewing) this.draft.forgetGenerated();
    this.closeImport();
    this.planService.loadPlans();
    this.openPlan(result.planId);
  }

  openPlan(id: string): void {
    this.router.navigate(['/plans', id]);
  }
}
