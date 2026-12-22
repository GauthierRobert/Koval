import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, finalize, map, Observable, of, switchMap } from 'rxjs';
import {
  downloadBlob,
  PacingPlansService,
  SavedPacingPlan,
  SavePacingPlanRequest,
} from '../../../services/pacing-plans.service';
import { PacingService } from '../../../services/pacing.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';

/**
 * Page-scoped state for saving, exporting, reopening and deleting pacing plans.
 * Provided by the pacing page so the saved flag resets with each page visit.
 */
@Injectable()
export class PacingSavedPlanStore {
  private plansService = inject(PacingPlansService);
  private pacingService = inject(PacingService);
  private confirmDialog = inject(ConfirmDialogService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  private savedIdSubject = new BehaviorSubject<string | null>(null);
  private busyIdSubject = new BehaviorSubject<string | null>(null);

  readonly plans$ = this.plansService.plans$;
  readonly plansFailed$ = this.plansService.plansFailed$;
  /** Id of the shown plan once it is saved (null for a fresh, unsaved plan). */
  readonly savedId$ = this.savedIdSubject.asObservable();
  /** Id being opened/deleted, or `'current'` while the shown plan is saved or exported. */
  readonly busyId$ = this.busyIdSubject.asObservable();

  loadList(): void {
    this.plansService.refresh();
  }

  /** A newly generated plan is not saved yet. */
  markUnsaved(): void {
    this.savedIdSubject.next(null);
  }

  /** A second click while the first one saves must not make a second plan. */
  private get busyWithShown(): boolean {
    return this.busyIdSubject.value === 'current';
  }

  save(request: SavePacingPlanRequest): void {
    if (this.busyWithShown) return;
    this.saveIfNeeded(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined }); // surfaced by the error interceptor
  }

  /** Exports the shown plan as CSV, saving it first when needed (export works on saved plans). */
  exportCsv(request: SavePacingPlanRequest): void {
    if (this.busyWithShown) return;
    this.saveIfNeeded(request)
      .pipe(
        switchMap((id) => {
          this.busyIdSubject.next('current');
          return this.plansService.exportCsv(id);
        }),
        finalize(() => this.busyIdSubject.next(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (blob) => downloadBlob(blob, `${slug(request.label)}.csv`),
        error: () => undefined,
      });
  }

  /** Loads a saved plan, shows it and hands it back so the page can restore its inputs. */
  open(id: string): Observable<SavedPacingPlan> {
    this.busyIdSubject.next(id);
    return this.plansService.get(id).pipe(
      map((saved) => {
        this.pacingService.showPlan(saved.plan);
        this.savedIdSubject.next(saved.id);
        return saved;
      }),
      finalize(() => this.busyIdSubject.next(null)),
    );
  }

  async remove(plan: SavedPacingPlan): Promise<void> {
    const ok = await this.confirmDialog.ask({
      message: this.translate.instant('PACING.SAVED.DELETE_CONFIRM', { label: plan.label }),
      danger: true,
    });
    if (!ok) return;
    this.busyIdSubject.next(plan.id);
    this.plansService
      .delete(plan.id)
      .pipe(
        finalize(() => this.busyIdSubject.next(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ error: () => undefined });
  }

  private saveIfNeeded(request: SavePacingPlanRequest): Observable<string> {
    const existing = this.savedIdSubject.value;
    if (existing) return of(existing);
    this.busyIdSubject.next('current');
    return this.plansService.save(request).pipe(
      map((saved) => {
        this.savedIdSubject.next(saved.id);
        return saved.id;
      }),
      finalize(() => this.busyIdSubject.next(null)),
    );
  }
}

/** File-name-safe version of a plan label. */
export function slug(label: string): string {
  const s = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'pacing-plan';
}
