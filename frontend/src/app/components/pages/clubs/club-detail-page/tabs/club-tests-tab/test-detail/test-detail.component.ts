import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  DestroyRef,
  inject,
} from '@angular/core';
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
import { EmptyStateComponent } from '../../../../../../shared/empty-state/empty-state.component';
import { uiLocale } from '../../../../../../../utils/locale.util';
import { AuthService } from '../../../../../../../services/auth.service';
import { ClubService } from '../../../../../../../services/club.service';
import { TranslateService } from '@ngx-translate/core';
import { sportLabelKey, targetLabelKey, unitLabelKey } from '../test-display.utils';
import { toDateKey } from '../../../../../../../utils/date.utils';
import { map, Observable } from 'rxjs';

import { IconComponent } from '../../../../../../shared/icon/icon.component';

@Component({
  selector: 'app-test-detail',
  standalone: true,
  imports: [
    IconComponent,
    CommonModule,
    FormsModule,
    TranslatePipe,
    TestFormModalComponent,
    ResultEntryModalComponent,
    ApplyReferencesConfirmModalComponent,
    TestResultsTableComponent,
    EmptyStateComponent,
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
  private readonly cdr = inject(ChangeDetectorRef);

  readonly test$ = this.testService.selectedTest$;
  readonly iterations$ = this.testService.iterations$;
  readonly selectedIterationId$ = this.testService.selectedIterationId$;
  readonly results$ = this.testService.results$;
  readonly members$ = this.clubService.allMembers$;

  readonly currentUserId$: Observable<string | null> = this.authService.user$.pipe(
    map((u) => u?.id ?? null),
  );

  readonly locale = uiLocale();
  showEditModal = false;
  showResultModal = false;
  showApplyModal = false;
  resultModalResult: ClubTestResult | null = null;
  resultModalRecordingFor: string | null = null;
  applyModalResult: ClubTestResult | null = null;
  newIterationLabel = '';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['testId']) {
      this.testService.loadTestDetail(this.club.id, this.testId);
      this.testService.loadIterations(this.club.id, this.testId);
      if (this.isCoach) this.clubService.loadAllMembers(this.club.id);
    }
  }

  onIterationChange(iterationId: string): void {
    this.testService.selectIteration(this.club.id, this.testId, iterationId || null);
  }

  startNewIteration(): void {
    if (!this.newIterationLabel.trim()) return;
    const req: CreateIterationRequest = {
      label: this.newIterationLabel.trim(),
      startDate: toDateKey(new Date()),
      endDate: null,
      closeCurrent: true,
    };
    this.testService
      .startIteration(this.club.id, this.testId, req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.afterAction(() => (this.newIterationLabel = '')),
        error: () => undefined,
      });
  }

  async closeIteration(iteration: ClubTestIteration): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
      message: this.translate.instant('CLUB_TESTS.CLOSE_ITERATION_CONFIRM', {
        label: iteration.label,
      }),
      confirmLabel: this.translate.instant('CLUB_TESTS.CLOSE_ITERATION'),
      danger: true,
    });
    if (!confirmed) return;
    this.testService
      .closeIteration(this.club.id, this.testId, iteration.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  openRecordOwn(): void {
    this.resultModalResult = null;
    this.resultModalRecordingFor = null;
    this.showResultModal = true;
  }

  openRecordFor(athleteId: string): void {
    this.resultModalResult = null;
    this.resultModalRecordingFor = athleteId;
    this.showResultModal = true;
  }

  openEditExisting(result: ClubTestResult): void {
    this.resultModalResult = result;
    this.resultModalRecordingFor = result.athleteId;
    this.showResultModal = true;
  }

  saveResult(req: RecordResultRequest, iterationId: string): void {
    this.testService
      .recordResult(this.club.id, this.testId, iterationId, req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.afterAction(() => (this.showResultModal = false)),
        error: () => undefined,
      });
  }

  openApply(result: ClubTestResult): void {
    this.applyModalResult = result;
    this.showApplyModal = true;
  }

  applyReferences(ruleIds: string[], iterationId: string): void {
    if (!this.applyModalResult) return;
    this.testService
      .applyReferences(this.club.id, this.testId, iterationId, this.applyModalResult.id, ruleIds)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () =>
          this.afterAction(() => {
            this.showApplyModal = false;
            this.applyModalResult = null;
          }),
        error: () => undefined,
      });
  }

  saveEdited(req: UpdateClubTestRequest): void {
    this.testService
      .updateTest(this.club.id, this.testId, req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.afterAction(() => (this.showEditModal = false)),
        error: () => undefined,
      });
  }

  async archive(): Promise<void> {
    const confirmed = await this.confirmDialog.ask({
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

  // HTTP errors in the handlers above are surfaced by the error interceptor.

  /** Apply local UI state after an async save and re-render (OnPush). */
  private afterAction(update: () => void): void {
    update();
    this.cdr.markForCheck();
  }

  sportLabelKey(s: string): string {
    return sportLabelKey(s);
  }
  unitLabelKey(u: string): string {
    return unitLabelKey(u);
  }
  targetLabelKey(t: string): string {
    return targetLabelKey(t);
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
