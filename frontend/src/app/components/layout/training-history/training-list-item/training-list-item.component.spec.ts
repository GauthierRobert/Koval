import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { TrainingListItemComponent } from './training-list-item.component';
import { TrainingService } from '../../../../services/training.service';
import { DurationEstimationService } from '../../../../services/duration-estimation.service';
import { ConfirmDialogService } from '../../../shared/confirm-dialog/confirm-dialog.service';
import { Training } from '../../../../models/training.model';

describe('TrainingListItemComponent', () => {
  let ask: ReturnType<typeof vi.fn>;
  let deleteTraining: ReturnType<typeof vi.fn>;
  let component: TrainingListItemComponent;

  beforeEach(() => {
    TestBed.resetTestingModule();
    ask = vi.fn();
    deleteTraining = vi.fn(() => of(undefined));
    TestBed.configureTestingModule({
      imports: [TrainingListItemComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: TrainingService,
          useValue: { deleteTraining, removeTrainingLocally: vi.fn() },
        },
        { provide: DurationEstimationService, useValue: { estimateDuration: () => 0 } },
        { provide: ConfirmDialogService, useValue: { ask } },
      ],
    });
    component = TestBed.createComponent(TrainingListItemComponent).componentInstance;
    component.training = { id: 't1', title: 'Threshold' } as Training;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('asks in-app before deleting and deletes once confirmed', async () => {
    ask.mockResolvedValue(true);
    await component.onDelete(new Event('click'));
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(deleteTraining).toHaveBeenCalledWith('t1');
  });

  it('keeps the workout when the user cancels', async () => {
    ask.mockResolvedValue(false);
    await component.onDelete(new Event('click'));
    expect(deleteTraining).not.toHaveBeenCalled();
  });

  it('stays on the open workout when the server could not delete it', async () => {
    ask.mockResolvedValue(true);
    deleteTraining.mockReturnValue(throwError(() => new Error('down')));
    await component.onDelete(new Event('click'));
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    expect(TestBed.inject(TrainingService).removeTrainingLocally).not.toHaveBeenCalled();
  });
});
