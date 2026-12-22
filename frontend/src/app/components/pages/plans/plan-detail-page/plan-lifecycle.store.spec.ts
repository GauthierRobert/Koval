import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TrainingPlan } from '../../../../models/plan.model';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { PlanService } from '../../../../services/plan.service';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { PlanStart } from '../plan-start-dialog/plan-start-dialog.component';
import { PlanLifecycleStore } from './plan-lifecycle.store';

const plan = { id: 'p1', title: 'Build', status: 'DRAFT' } as TrainingPlan;
const start = { startDate: '2026-12-28', athleteIds: [] } as unknown as PlanStart;

describe('PlanLifecycleStore', () => {
  const plans = {
    activatePlan: vi.fn(),
    deletePlan: vi.fn(),
    pausePlan: vi.fn(),
    loadFigures: vi.fn(),
  };
  const show = vi.fn();
  const navigate = vi.fn();
  const ask = vi.fn(async () => true);
  let store: PlanLifecycleStore;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        PlanLifecycleStore,
        { provide: PlanService, useValue: plans },
        { provide: Router, useValue: { navigate } },
        { provide: ErrorToastService, useValue: { show } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: ConfirmDialogService, useValue: { ask } },
      ],
    });
    store = TestBed.inject(PlanLifecycleStore);
    store.openStartDialog();
  });

  it('activates once for a double click, then closes the dialog and says so', () => {
    const answer = new Subject<TrainingPlan>();
    plans.activatePlan.mockReturnValue(answer);
    store.activate(plan, start);
    store.activate(plan, start);
    expect(plans.activatePlan).toHaveBeenCalledOnce();
    answer.next(plan);
    answer.complete();
    expect(store.startDialogOpen()).toBe(false);
    expect(store.starting()).toBe(false);
    expect(show).toHaveBeenCalledWith('PLANS.TOAST_ACTIVATED', 'success', 4000);
  });

  it('keeps the dialog with its error when activating fails', () => {
    plans.activatePlan.mockReturnValue(throwError(() => ({ status: 503 })));
    store.activate(plan, start);
    expect(store.startDialogOpen()).toBe(true);
    expect(store.startError()).toEqual({ status: 503 });
    expect(show).not.toHaveBeenCalled();
  });

  it('leaves for the list after deleting, and stays usable when that fails', async () => {
    plans.deletePlan.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    await store.confirm(plan, 'delete');
    expect(store.deleting()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    plans.deletePlan.mockReturnValueOnce(of(undefined));
    await store.confirm(plan, 'delete');
    expect(store.deleting()).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/plans']);
  });

  it('does nothing when the question is refused', async () => {
    ask.mockResolvedValueOnce(false);
    await store.confirm(plan, 'pause');
    expect(plans.pausePlan).not.toHaveBeenCalled();
  });
});
