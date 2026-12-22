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

import { readableFormula } from '../test-form-modal/test-form.utils';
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

  readonly test$ = this.testService.selectedTest$;
  readonly iterations$ = this.testService.iterations$;
  readonly selectedIterationId$ = this.testService.selectedIterationId$;
  readonly results$ = this.testService.results$;
  readonly members$ = this.clubService.allMembers$;

  readonly currentUserId$: Observable<string | null> = this.authService.user$.pipe(
    map((u) => u?.id ?? null),
  );

  readonly locale = uiLocale();
  readonly readableFormula = readableFormula;
  readonly showEditModal = signal(false);
  readonly showResultModal = signal(false);
  readonly showApplyModal = signal(false);
  readonly resultModalResult = signal<ClubTestResult | null>(null);
  readonly resultModalRecordingFor = signal<string | null>(null);
  readonly applyModalResult = signal<ClubTestResult | null>(null);
  readonly newIterationLabel = signal('');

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
    const label = this.newIterationLabel().trim();
    if (!label) return;
    const req: CreateIterationRequest = {
      label,
      startDate: toDateKey(new Date()),
      endDate: null,
      closeCurrent: true,
    };
    this.testService
      .startIteration(this.club.id, this.testId, req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.newIterationLabel.set(''),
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
    this.resultModalResult.set(null);
    this.resultModalRecordingFor.set(null);
    this.showResultModal.set(true);
  }

  openRecordFor(athleteId: string): void {
    this.resultModalResult.set(null);
    this.resultModalRecordingFor.set(athleteId);
    this.showResultModal.set(true);
  }

  openEditExisting(result: ClubTestResult): void {
    this.resultModalResult.set(result);
    this.resultModalRecordingFor.set(result.athleteId);
    this.showResultModal.set(true);
  }

  saveResult(req: RecordResultRequest, iterationId: string): void {
    this.testService
      .recordResult(this.club.id, this.testId, iterationId, req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.showResultModal.set(false),
        error: () => undefined,
      });
  }

  openApply(result: ClubTestResult): void {
    this.applyModalResult.set(result);
    this.showApplyModal.set(true);
  }

  applyReferences(ruleIds: string[], iterationId: string): void {
    const result = this.applyModalResult();
    if (!result) return;
    this.testService
      .applyReferences(this.club.id, this.testId, iterationId, result.id, ruleIds)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.showApplyModal.set(false);
          this.applyModalResult.set(null);
        },
        error: () => undefined,
      });
  }

  saveEdited(req: UpdateClubTestRequest): void {
    this.testService
      .updateTest(this.club.id, this.testId, req)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.showEditModal.set(false),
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
