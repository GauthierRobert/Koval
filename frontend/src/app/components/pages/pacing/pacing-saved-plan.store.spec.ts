import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import {
  PacingPlansService,
  SavedPacingPlan,
  SavePacingPlanRequest,
} from '../../../services/pacing-plans.service';
import { PacingService } from '../../../services/pacing.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { PacingSavedPlanStore } from './pacing-saved-plan.store';

describe('PacingSavedPlanStore', () => {
  it('saves one plan for a double click, and can save again after a failure', () => {
    const answers: Subject<SavedPacingPlan>[] = [];
    const save = vi.fn(() => {
      const answer = new Subject<SavedPacingPlan>();
      answers.push(answer);
      return answer;
    });
    TestBed.configureTestingModule({
      providers: [
        PacingSavedPlanStore,
        {
          provide: PacingPlansService,
          useValue: { save, plans$: of([]), plansFailed$: of(false) },
        },
        { provide: PacingService, useValue: {} },
        { provide: ConfirmDialogService, useValue: {} },
        { provide: TranslateService, useValue: {} },
      ],
    });
    const store = TestBed.inject(PacingSavedPlanStore);
    let savedId: string | null = null;
    store.savedId$.subscribe((id) => (savedId = id));
    const request = { label: 'Race' } as SavePacingPlanRequest;

    store.save(request);
    store.save(request);
    expect(save).toHaveBeenCalledOnce();

    answers[0].error(new Error('503'));
    store.save(request);
    expect(save).toHaveBeenCalledTimes(2);
    answers[1].next({ id: 'p1' } as SavedPacingPlan);
    answers[1].complete();
    expect(savedId).toBe('p1');

    store.save(request);
    expect(save).toHaveBeenCalledTimes(2);
  });
});
