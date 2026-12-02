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
import { TranslateModule } from '@ngx-translate/core';
import { ClubDetail } from '../../../../../../../models/club.model';
import { SPORT_BANNER_COLORS } from '../../../../../../../models/plan.model';
import {
  ClubTestDetail,
  ClubTestIteration,
  ClubTestResult,
  ClubTestService,
  CreateIterationRequest,
  RecordResultRequest,
  TestSegment,
  UpdateClubTestRequest,
} from '../../../../../../../services/club-test.service';
import { TestFormModalComponent } from '../test-form-modal/test-form-modal.component';
import { ResultEntryModalComponent } from '../result-entry-modal/result-entry-modal.component';
import { ApplyReferencesConfirmModalComponent } from '../apply-references-confirm-modal/apply-references-confirm-modal.component';
import { AuthService } from '../../../../../../../services/auth.service';
import { TranslateService } from '@ngx-translate/core';
import { sportLabelKey, targetLabelKey, unitLabelKey } from '../test-display.utils';
import { toDateKey } from '../../../../../../../utils/date.utils';
import { map, Observable } from 'rxjs';

@Component({
  selector: 'app-test-detail',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslateModule,
    TestFormModalComponent,
    ResultEntryModalComponent,
    ApplyReferencesConfirmModalComponent,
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
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly test$ = this.testService.selectedTest$;
  readonly iterations$ = this.testService.iterations$;
  readonly selectedIterationId$ = this.testService.selectedIterationId$;
  readonly results$ = this.testService.results$;

  readonly currentUserId$: Observable<string | null> = this.authService.user$.pipe(
    map((u) => u?.id ?? null),
  );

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

  closeIteration(iteration: ClubTestIteration): void {
    const msg = this.translate.instant('CLUB_TESTS.CLOSE_ITERATION_CONFIRM', {
      label: iteration.label,
    });
    if (!confirm(msg)) return;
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

  archive(): void {
    if (!confirm(this.translate.instant('CLUB_TESTS.ARCHIVE_CONFIRM'))) return;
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

  trackByResultId(_index: number, r: ClubTestResult): string {
    return r.id;
  }

  sportColor(sport: string): { bg: string; border: string; text: string } {
    return (
      SPORT_BANNER_COLORS[sport] ?? {
        bg: 'rgba(255,157,0,0.15)',
        border: '#ff9d00',
        text: '#ff9d00',
      }
    );
  }

  formatSegmentValue(seg: TestSegment, value: number | undefined): string {
    if (value === undefined || value === null) return '—';
    if (
      seg.resultUnit === 'SECONDS' ||
      seg.resultUnit === 'PACE_S_PER_KM' ||
      seg.resultUnit === 'PACE_S_PER_100M'
    ) {
      return this.formatSeconds(value);
    }
    if (seg.resultUnit === 'WATTS') return `${Math.round(value)} W`;
    if (seg.resultUnit === 'METERS') return `${Math.round(value)} m`;
    return value.toString();
  }

  private formatSeconds(totalSeconds: number): string {
    const total = Math.round(totalSeconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }
}
