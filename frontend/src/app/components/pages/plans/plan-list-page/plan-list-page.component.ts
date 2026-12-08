import { ChangeDetectionStrategy, Component, ElementRef, inject, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PlanService } from '../../../../services/plan.service';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { PlanSportType, PlanStatus, TrainingPlan } from '../../../../models/plan.model';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { CloseOnEscapeDirective } from '../../../shared/close-on-escape/close-on-escape.directive';
import { NotationImportModalComponent } from '../../../shared/notation-import-modal/notation-import-modal.component';
import { PlanImportResponse } from '../../../../models/notation.model';
import { PlanGenerationResponse } from '../../../../models/plan-generation.model';
import {
  PlanCreateChooserComponent,
  PlanCreateMode,
} from '../plan-create-chooser/plan-create-chooser.component';
import { PlanAiWizardComponent } from '../plan-ai-wizard/plan-ai-wizard.component';

import { IconComponent } from '../../../shared/icon/icon.component';

@Component({
  selector: 'app-plan-list-page',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    FormsModule,
    TranslatePipe,
    SportIconComponent,
    ModalShellComponent,
    CloseOnEscapeDirective,
    NotationImportModalComponent,
    PlanCreateChooserComponent,
    PlanAiWizardComponent,
  ],
  templateUrl: './plan-list-page.component.html',
  styleUrl: './plan-list-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanListPageComponent {
  private planService = inject(PlanService);
  private router = inject(Router);

  plans$ = this.planService.plans$;
  loading$ = this.planService.loading$;

  // Create form
  showCreateForm = false;
  newTitle = '';
  newDescription = '';
  newSport: PlanSportType = 'CYCLING';
  newDurationWeeks = 4;

  /** Focus the title as soon as the create form renders. */
  @ViewChild('planTitle') set planTitleInput(el: ElementRef<HTMLInputElement> | undefined) {
    el?.nativeElement.focus();
  }

  // Delete confirmation
  planToDelete: TrainingPlan | null = null;

  /** "How do you want to create your plan?" — asked before anything else. */
  showChooser = false;
  /** "Generate a plan with AI" questionnaire. */
  showAiWizard = false;
  /** "Plan from text" dialog. */
  showImportModal = false;
  /** The AI's plan, opened for review in the plan-from-text dialog. */
  generatedPlan: PlanGenerationResponse | null = null;

  onModeChosen(mode: PlanCreateMode): void {
    this.showChooser = false;
    this.showCreateForm = mode === 'manual';
    this.showAiWizard = mode === 'ai';
    this.showImportModal = mode === 'text';
    this.generatedPlan = null;
  }

  /** The AI wrote the plan: review (and fix if needed) its text before creating it. */
  onPlanGenerated(result: PlanGenerationResponse): void {
    this.showAiWizard = false;
    this.generatedPlan = result;
    this.showImportModal = true;
  }

  closeImport(): void {
    this.showImportModal = false;
    this.generatedPlan = null;
  }

  /** A plan created from text: refresh the list and open it. */
  onPlanImported(result: PlanImportResponse): void {
    this.closeImport();
    this.planService.loadPlans();
    this.router.navigate(['/plans', result.planId]);
  }

  statusClass(status: PlanStatus): string {
    return 'status-' + status.toLowerCase();
  }

  workoutCount(plan: TrainingPlan): number {
    return plan.weeks?.reduce((sum, w) => sum + (w.days?.length ?? 0), 0) ?? 0;
  }

  openPlan(plan: TrainingPlan): void {
    this.router.navigate(['/plans', plan.id]);
  }

  createPlan(): void {
    if (!this.newTitle.trim()) return;

    this.planService
      .createPlan({
        title: this.newTitle.trim(),
        description: this.newDescription.trim(),
        sportType: this.newSport,
        durationWeeks: this.newDurationWeeks,
        weeks: Array.from({ length: this.newDurationWeeks }, (_, i) => ({
          weekNumber: i + 1,
          days: [],
        })),
        athleteIds: [],
      })
      .subscribe({
        next: (plan) => {
          this.showCreateForm = false;
          this.newTitle = '';
          this.newDescription = '';
          this.router.navigate(['/plans', plan.id]);
        },
      });
  }

  confirmDelete(event: Event, plan: TrainingPlan): void {
    event.stopPropagation();
    this.planToDelete = plan;
  }

  cancelDelete(): void {
    this.planToDelete = null;
  }

  deletePlan(): void {
    if (!this.planToDelete) return;
    this.planService.deletePlan(this.planToDelete.id).subscribe();
    this.planToDelete = null;
  }
}
