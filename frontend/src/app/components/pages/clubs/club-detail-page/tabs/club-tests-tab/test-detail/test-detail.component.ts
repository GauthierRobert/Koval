import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubDetail } from '../../../../../../../models/club.model';
import {
  ClubTestDetail,
  ClubTestIteration,
  ClubTestResult,
  ClubTestService,
  CreateIterationRequest,
  RecordResultRequest,
  UpdateClubTestRequest,
} from '../../../../../../../services/club-test.service';
import { TestFormModalComponent } from '../test-form-modal/test-form-modal.component';
import { ResultEntryModalComponent } from '../result-entry-modal/result-entry-modal.component';
import { ApplyReferencesConfirmModalComponent } from '../apply-references-confirm-modal/apply-references-confirm-modal.component';
import { TestResultsTableComponent } from '../test-results-table/test-results-table.component';
import { ConfirmDialogService } from '../../../../../../shared/confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../../../../../../shared/load-error/load-error.component';
import { EmptyStateComponent } from '../../../../../../shared/empty-state/empty-state.component';
import { uiLocale } from '../../../../../../../utils/locale.util';
import { ErrorToastService } from '../../../../../../../services/error-toast.service';
import { AuthService } from '../../../../../../../services/auth.service';
import { ClubService } from '../../../../../../../services/club.service';
import { TranslateService } from '@ngx-translate/core';
import { NewPeriodModalComponent } from '../new-period-modal/new-period-modal.component';
import { TestProtocolComponent } from '../test-protocol/test-protocol.component';
import { MENU_BELOW_END } from '../../../../../../../utils/menu-positions.util';
import { toDateKey } from '../../../../../../../utils/date.utils';
import { finalize, map, Observable } from 'rxjs';

import { IconComponent } from '../../../../../../shared/icon/icon.component';

@Component({
  selector: 'app-test-detail',
  standalone: true,
  imports: [
    IconComponent,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    CommonModule,
    FormsModule,
    NewPeriodModalComponent,
    TestProtocolComponent,
    TranslatePipe,
    TestFormModalComponent,
    ResultEntryModalComponent,
    ApplyReferencesConfirmModalComponent,
    TestResultsTableComponent,
    EmptyStateComponent,
    LoadErrorComponent,
  ],
  templateUrl: './test-detail.component.html',
  styleUrl: './test-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestDetailComponent implements OnChanges {
  @Input() club!: ClubDetail;
  @Input() testId!: string;
  @Input() isCoach = false;
  @Output() back = new EventEmitter<void>();

  private readonly testService = inject(ClubTestService);
  private readonly authService = inject(AuthService);
  private readonly clubService = inject(ClubService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toasts = inject(ErrorToastService);

  readonly test$ = this.testService.selectedTest$;
  readonly iterations$ = this.testService.iterations$;
  readonly selectedIterationId$ = this.testService.selectedIterationId$;
  readonly results$ = this.testService.results$;
  readonly testPhase$ = this.testService.selectedTestPhase$;
  readonly iterationsPhase$ = this.testService.iterationsPhase$;
  readonly resultsPhase$ = this.testService.resultsPhase$;
  readonly members$ = this.clubService.allMembers$;

  readonly currentUserId$: Observable<string | null> = this.authService.user$.pipe(
    map((u) => u?.id ?? null),
  );

  readonly locale = uiLocale();
  readonly showEditModal = signal(false);
  readonly showResultModal = signal(false);
  readonly resultModalResult = signal<ClubTestResult | null>(null);
  readonly applyModalResult = signal<ClubTestResult | null>(null);
  readonly showNewPeriod = signal(false);
  /** One dialog is open at a time, so they share the saving state and the reason it failed. */
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);
  readonly menuPositions = MENU_BELOW_END;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['testId']) {
      this.loadTest();
      this.loadPeriods();
      if (this.isCoach) this.clubService.loadAllMembers(this.club.id);
    }
  }

  loadTest(): void {
    this.testService.loadTestDetail(this.club.id, this.testId);
  }

  loadPeriods(): void {
    this.testService.loadIterations(this.club.id, this.testId);
  }

  onIterationChange(iterationId: string): void {
    this.testService.selectIteration(this.club.id, this.testId, iterationId || null);
  }

  startNewIteration(label: string): void {
    const req: CreateIterationRequest = {
      label,
      startDate: toDateKey(new Date()),
      endDate: null,
      closeCurrent: true,
    };
    this.submit(this.testService.startIteration(this.club.id, this.testId, req), () =>
      this.showNewPeriod.set(false),
    );
  }

  openNewPeriod(): void {
    this.saveError.set(null);
    this.showNewPeriod.set(true);
  }

  openEdit(): void {
    this.saveError.set(null);
    this.showEditModal.set(true);
  }

  /** Sends what a dialog holds: it closes once saved, and stays open with the reason if not. */
  private submit(request: Observable<unknown>, done: () => void): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({ next: done, error: (err: unknown) => this.saveError.set(err) });
  }

  async closeIteration(iteration: ClubTestIteration): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('CLUB_TESTS.CLOSE_ITERATION_TITLE', { label: iteration.label }),
      message: this.translate.instant('CLUB_TESTS.CLOSE_ITERATION_CONFIRM'),
      confirmLabel: this.translate.instant('CLUB_TESTS.CLOSE_ITERATION'),
      danger: true,
    });
    if (!confirmed) return;
    this.testService
      .closeIteration(this.club.id, this.testId, iteration.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  /** `own`: the athlete's own result of this period, shown so that updating never starts blank. */
  openRecord(own: ClubTestResult | undefined): void {
    this.openResult(this.isCoach ? null : (own ?? null));
  }

  openEditExisting(result: ClubTestResult): void {
    this.openResult(result);
  }

  private openResult(result: ClubTestResult | null): void {
    this.saveError.set(null);
    this.resultModalResult.set(result);
    this.showResultModal.set(true);
  }

  saveResult(req: RecordResultRequest, iterationId: string): void {
    this.submit(this.testService.recordResult(this.club.id, this.testId, iterationId, req), () =>
      this.showResultModal.set(false),
    );
  }

  openApply(result: ClubTestResult): void {
    this.saveError.set(null);
    this.applyModalResult.set(result);
  }

  applyReferences(ruleIds: string[], iterationId: string, result: ClubTestResult): void {
    this.submit(
      this.testService.applyReferences(this.club.id, this.testId, iterationId, result.id, ruleIds),
      () => {
        this.applyModalResult.set(null);
        this.toasts.show(this.translate.instant('CLUB_TESTS.APPLIED_TOAST'), 'success');
      },
    );
  }

  saveEdited(req: UpdateClubTestRequest): void {
    this.submit(this.testService.updateTest(this.club.id, this.testId, req), () =>
      this.showEditModal.set(false),
    );
  }

  async archive(): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('CLUB_TESTS.ARCHIVE_TITLE'),
      message: this.translate.instant('CLUB_TESTS.ARCHIVE_CONFIRM'),
      confirmLabel: this.translate.instant('CLUB_TESTS.ARCHIVE'),
      danger: true,
    });
    if (!confirmed) return;
    this.testService
      .archiveTest(this.club.id, this.testId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.back.emit(), error: () => undefined });
  }

  ownResult(results: ClubTestResult[], currentUserId: string | null): ClubTestResult | undefined {
    if (!currentUserId) return undefined;
    return results.find((r) => r.athleteId === currentUserId);
  }

  visibleResults(
    test: ClubTestDetail | null,
    results: ClubTestResult[],
    currentUserId: string | null,
  ): ClubTestResult[] {
    if (!test) return [];
    if (this.isCoach || test.competitionMode) return results;
    if (!currentUserId) return [];
    return results.filter((r) => r.athleteId === currentUserId);
  }

  selectedIteration(
    iterations: ClubTestIteration[],
    id: string | null,
  ): ClubTestIteration | undefined {
    return iterations.find((i) => i.id === id) ?? undefined;
  }
}
