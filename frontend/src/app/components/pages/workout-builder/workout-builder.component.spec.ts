import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WorkoutBuilderComponent } from './workout-builder.component';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';

describe('WorkoutBuilderComponent leave confirmation', () => {
  let ask: ReturnType<typeof vi.fn>;
  let component: WorkoutBuilderComponent;

  beforeEach(() => {
    TestBed.resetTestingModule();
    ask = vi.fn();
    TestBed.configureTestingModule({
      imports: [WorkoutBuilderComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: ConfirmDialogService, useValue: { ask } },
      ],
    });
    component = TestBed.createComponent(WorkoutBuilderComponent).componentInstance;
  });

  it('leaves without asking when nothing changed', () => {
    vi.spyOn(component, 'hasUnsavedChanges').mockReturnValue(false);
    expect(component.confirmLeave()).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks in-app before discarding unsaved changes and follows the answer', async () => {
    vi.spyOn(component, 'hasUnsavedChanges').mockReturnValue(true);
    ask.mockResolvedValue(false);
    await expect(component.confirmLeave()).resolves.toBe(false);
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
  });
});
