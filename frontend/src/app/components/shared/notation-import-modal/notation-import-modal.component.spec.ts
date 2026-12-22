import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import { filter } from 'rxjs/operators';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotationImportModalComponent } from './notation-import-modal.component';
import { NotationService } from '../../../services/notation.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { BatchPreviewResponse, PlanPreviewResponse } from '../../../models/notation.model';

const BATCH_PREVIEW: BatchPreviewResponse = {
  valid: true,
  errors: [],
  workouts: [
    {
      line: 1,
      title: 'Threshold',
      sport: 'RUNNING',
      durationSeconds: 3000,
      estimatedTss: 60,
      existing: false,
    },
  ],
};

const PLAN_PREVIEW: PlanPreviewResponse = {
  title: 'Block',
  sport: 'CYCLING',
  durationWeeks: 2,
  workouts: [],
  weeks: [],
  errors: [{ line: 3, message: 'Unknown workout @x' }],
  valid: false,
};

describe('NotationImportModalComponent', () => {
  let notation: Record<string, ReturnType<typeof vi.fn>>;
  let toast: { show: ReturnType<typeof vi.fn> };

  function create(mode: 'batch' | 'plan') {
    const fixture = TestBed.createComponent(NotationImportModalComponent);
    fixture.componentRef.setInput('mode', mode);
    return fixture.componentInstance;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    notation = {
      previewBatch: vi.fn(() => of(BATCH_PREVIEW)),
      importBatch: vi.fn(() =>
        of({ trainings: [{ id: 't1', title: 'Threshold', sport: 'RUNNING' }] }),
      ),
      previewPlan: vi.fn(() => of(PLAN_PREVIEW)),
      createPlan: vi.fn(),
      parse: vi.fn(),
    };
    toast = { show: vi.fn() };
    TestBed.configureTestingModule({
      imports: [NotationImportModalComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService(),
        { provide: NotationService, useValue: notation },
        { provide: ErrorToastService, useValue: toast },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('previews the batch once typing pauses, and marks it valid', async () => {
    const modal = create('batch');
    const settled = firstValueFrom(modal.preview$.pipe(filter((p) => !p.pending && !!p.batch)));
    modal.onInput('RUN | Threshold | 3x(10min 95%)');
    modal.onInput('RUN | Threshold | 3x(10min 95%) r2min');
    await vi.advanceTimersByTimeAsync(400);

    const preview = await settled;
    expect(notation['previewBatch']).toHaveBeenCalledTimes(1);
    expect(notation['previewBatch']).toHaveBeenCalledWith('RUN | Threshold | 3x(10min 95%) r2min');
    expect(preview.valid).toBe(true);
    expect(preview.batch?.workouts[0].title).toBe('Threshold');
  });

  it('imports the batch and tells the page so it can refresh the workout list', () => {
    const modal = create('batch');
    const imported = vi.fn();
    modal.batchImported.subscribe(imported);
    modal.onInput('RUN | Threshold | 3x(10min 95%)');
    modal.submit();

    expect(notation['importBatch']).toHaveBeenCalledWith('RUN | Threshold | 3x(10min 95%)');
    expect(imported).toHaveBeenCalledWith(
      expect.objectContaining({ trainings: expect.any(Array) }),
    );
    expect(toast.show).toHaveBeenCalledWith(expect.any(String), 'success');
    expect(modal.importing()).toBe(false);
  });

  it('previews a plan with its line errors and keeps it invalid', async () => {
    const modal = create('plan');
    const settled = firstValueFrom(modal.preview$.pipe(filter((p) => !p.pending && !!p.plan)));
    modal.onInput('PLAN Block | BIKE\nW1\n  TUE @x');
    await vi.advanceTimersByTimeAsync(400);

    const preview = await settled;
    expect(notation['previewPlan']).toHaveBeenCalled();
    expect(preview.valid).toBe(false);
    expect(preview.plan?.errors[0].line).toBe(3);
  });

  it('selects the line of a clicked error in the editor', () => {
    const fixture = TestBed.createComponent(NotationImportModalComponent);
    fixture.componentRef.setInput('mode', 'plan');
    fixture.componentRef.setInput('initialText', 'PLAN Block | BIKE\nW1\n  MON @x');
    fixture.detectChanges();
    const textarea = document.querySelector<HTMLTextAreaElement>('#notation-text')!;
    textarea.scrollIntoView = vi.fn();

    fixture.componentInstance.showLine(3);

    expect(textarea.value.slice(textarea.selectionStart, textarea.selectionEnd)).toBe('  MON @x');
    expect(document.activeElement).toBe(textarea);
  });

  it('does not submit an empty text', () => {
    const modal = create('batch');
    modal.submit();
    expect(notation['importBatch']).not.toHaveBeenCalled();
  });

  it('says that the text could not be checked, keeps it, and checks it again on request', async () => {
    notation['previewBatch'].mockReturnValueOnce(throwError(() => ({ status: 503 })));
    const modal = create('batch');
    const states: { error?: unknown; valid: boolean }[] = [];
    modal.preview$.subscribe((p) => states.push(p));
    modal.onInput('RUN | Threshold | 3x(10min 95%)');
    await vi.advanceTimersByTimeAsync(400);
    expect(states.at(-1)?.error).toBeTruthy();
    expect(modal.text).toBe('RUN | Threshold | 3x(10min 95%)');

    modal.recheck$.next();
    expect(states.at(-1)?.error).toBeUndefined();
    expect(states.at(-1)?.valid).toBe(true);
  });

  it('keeps the dialog and its text when creating fails, and says why', () => {
    notation['importBatch'].mockReturnValue(throwError(() => ({ status: 503 })));
    const modal = create('batch');
    const imported = vi.fn();
    modal.batchImported.subscribe(imported);
    modal.onInput('RUN | Threshold | 3x(10min 95%)');
    modal.submit();
    expect(imported).not.toHaveBeenCalled();
    expect(modal.importing()).toBe(false);
    expect(modal.saveError()).toEqual({ status: 503 });
    expect(modal.unsaved).toBe(true);
  });
});
