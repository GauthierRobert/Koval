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

  /** "Plan from text" dialog. */
  showImportModal = false;

  /** A plan created from text: refresh the list and open it. */
  onPlanImported(result: PlanImportResponse): void {
    this.showImportModal = false;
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

  toggleCreateForm(): void {
    this.showCreateForm = !this.showCreateForm;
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
