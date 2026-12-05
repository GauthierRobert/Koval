import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { WorkoutVisualizationComponent } from './workout-visualization.component';
import { TrainingService } from '../../../services/training.service';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
import { Training } from '../../../models/training.model';

describe('WorkoutVisualizationComponent delete', () => {
  let ask: ReturnType<typeof vi.fn>;
  let deleteTraining: ReturnType<typeof vi.fn>;
  let component: WorkoutVisualizationComponent;

  beforeEach(() => {
    TestBed.resetTestingModule();
    ask = vi.fn();
    deleteTraining = vi.fn(() => of(undefined));
    TestBed.configureTestingModule({
      imports: [WorkoutVisualizationComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: TrainingService, useValue: { deleteTraining, selectTraining: vi.fn() } },
        { provide: ConfirmDialogService, useValue: { ask } },
      ],
    });
    component = TestBed.createComponent(WorkoutVisualizationComponent).componentInstance;
    component.training = { id: 't1', title: 'VO2 max' } as Training;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('deletes the workout after the in-app confirmation', async () => {
    ask.mockResolvedValue(true);
    await component.deleteTraining();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(deleteTraining).toHaveBeenCalledWith('t1');
  });

  it('keeps the workout when the user cancels', async () => {
    ask.mockResolvedValue(false);
    await component.deleteTraining();
    expect(deleteTraining).not.toHaveBeenCalled();
  });
});
