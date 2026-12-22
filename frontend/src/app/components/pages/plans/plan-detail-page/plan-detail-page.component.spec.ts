import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { PlanDetailPageComponent } from './plan-detail-page.component';
import { PlanService } from '../../../../services/plan.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { TrainingPlan } from '../../../../models/plan.model';

/** An edited plan shows at once (restoreSelectedPlan), is saved (updatePlan), or rolled back. */
describe('PlanDetailPageComponent — saving', () => {
  let component: PlanDetailPageComponent;
  let updatePlan: ReturnType<typeof vi.fn>;
  let restoreSelectedPlan: ReturnType<typeof vi.fn>;

  function makePlan(): TrainingPlan {
    return {
      id: 'plan-1',
      title: 'Tri base',
      sportType: 'BRICK',
      createdBy: 'me',
      startDate: '2030-01-07',
      durationWeeks: 1,
      status: 'DRAFT',
      weeks: [{ weekNumber: 1, days: [] }],
      athleteIds: [],
      createdAt: '2030-01-01T00:00:00Z',
    };
  }

  beforeEach(() => {
    updatePlan = vi.fn(() => of({}));
    restoreSelectedPlan = vi.fn();
    TestBed.configureTestingModule({
      imports: [PlanDetailPageComponent],
      providers: [
        provideTranslateService(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: PlanService,
          useValue: {
            selectedPlan$: of(null),
            selectedPlanLoading$: of(false),
            selectedPlanError$: of(null),
            figuresFailed$: of(false),
            progress$: of(null),
            analytics$: of(null),
            updatePlan,
            restoreSelectedPlan,
            loadPlan: () => undefined,
            loadFigures: () => undefined,
          },
        },
      ],
    });
    component = TestBed.createComponent(PlanDetailPageComponent).componentInstance;
  });

  it('shows an edit at once and saves it', () => {
    const next = { ...makePlan(), title: 'Tri build' };
    component.save(makePlan(), next);
    expect(restoreSelectedPlan).toHaveBeenCalledWith(next);
    expect(updatePlan).toHaveBeenCalledWith('plan-1', next);
  });

  it('rolls back to the previous plan and shows a toast when saving fails', () => {
    updatePlan.mockReturnValue(throwError(() => new Error('boom')));
    const toastSpy = vi.spyOn(TestBed.inject(ErrorToastService), 'show');
    const plan = makePlan();

    component.save(plan, { ...plan, title: 'Tri build' });

    expect(restoreSelectedPlan).toHaveBeenLastCalledWith(plan);
    expect(toastSpy).toHaveBeenCalledWith('PLANS.SAVE_FAILED_REVERTED', 'warning');
  });
});
