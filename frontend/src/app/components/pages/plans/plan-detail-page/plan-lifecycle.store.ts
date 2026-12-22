import { inject, Injectable, OnDestroy, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { finalize, Observable, Subscription } from 'rxjs';
import { TrainingPlan } from '../../../../models/plan.model';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { PlanService } from '../../../../services/plan.service';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { PlanStart } from '../plan-start-dialog/plan-start-dialog.component';

/** Only an active plan takes its workouts off the calendar when it is deleted (backend). */
const deleteBody = ({ status }: TrainingPlan): string =>
  status === 'ACTIVE' || status === 'DRAFT' ? `BODY_${status}` : 'BODY_STOPPED';

/** Activating, pausing, completing and deleting the open plan. Provided by the plan page. */
@Injectable()
export class PlanLifecycleStore implements OnDestroy {
  private readonly plans = inject(PlanService);
  private readonly router = inject(Router);
  private readonly toast = inject(ErrorToastService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly requests = new Subscription();

  readonly startDialogOpen = signal(false);
  readonly starting = signal(false);
  readonly startError = signal<unknown>(null);
  /** The plan is gone on purpose: the page must not say "not available" on its way out. */
  readonly deleting = signal(false);

  ngOnDestroy(): void {
    this.requests.unsubscribe();
  }

  openStartDialog(): void {
    this.startError.set(null);
    this.startDialogOpen.set(true);
  }

  /** The dialog keeps its choices until the plan is on the calendar. */
  activate(plan: TrainingPlan, start: PlanStart): void {
    if (this.starting()) return;
    this.starting.set(true);
    this.startError.set(null);
    this.requests.add(
      this.plans
        .activatePlan(plan.id, start.startDate, start.athleteIds)
        .pipe(finalize(() => this.starting.set(false)))
        .subscribe({
          next: () => {
            this.startDialogOpen.set(false);
            this.plans.loadFigures(plan.id);
            this.say(plan.status === 'PAUSED' ? 'RESUMED' : 'ACTIVATED');
          },
          error: (error) => this.startError.set(error),
        }),
    );
  }

  async confirm(plan: TrainingPlan, action: 'pause' | 'complete' | 'delete'): Promise<void> {
    const text = (part: string): string =>
      this.translate.instant(`PLANS.CONFIRM_${action.toUpperCase()}_${part}`, {
        title: plan.title,
      });
    const confirmed = await this.confirmDialog.ask({
      title: text('TITLE'),
      message: text(action === 'delete' ? deleteBody(plan) : 'BODY'),
      confirmLabel: text('BTN'),
      danger: action === 'delete',
    });
    if (!confirmed) return;
    switch (action) {
      case 'pause':
        return this.run(this.plans.pausePlan(plan.id), () => {
          this.plans.loadFigures(plan.id);
          this.say('PAUSED');
        });
      case 'complete':
        return this.run(this.plans.completePlan(plan.id), () => {
          this.plans.loadFigures(plan.id);
          this.say('COMPLETED');
        });
      case 'delete':
        this.deleting.set(true);
        return this.run(this.plans.deletePlan(plan.id), () => {
          this.say('DELETED');
          void this.router.navigate(['/plans']);
        });
    }
  }

  private say(outcome: 'ACTIVATED' | 'RESUMED' | 'PAUSED' | 'COMPLETED' | 'DELETED'): void {
    this.toast.show(this.translate.instant(`PLANS.TOAST_${outcome}`), 'success', 4000);
  }

  /** HTTP failures are toasted by the error interceptor; there is nothing to roll back here. */
  private run(request: Observable<unknown>, done: () => void): void {
    this.requests.add(request.subscribe({ next: done, error: () => this.deleting.set(false) }));
  }
}
