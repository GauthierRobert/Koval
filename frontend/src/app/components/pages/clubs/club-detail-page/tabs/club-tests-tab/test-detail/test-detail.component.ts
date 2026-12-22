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
} from '../../../../../../../services/club-test.service';
import { TestResultsTableComponent } from '../test-results-table/test-results-table.component';
import { ErrorToastService } from '../../../../../../../services/error-toast.service';
import { ConfirmDialogService } from '../../../../../../shared/confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../../../../../../shared/load-error/load-error.component';
import { EmptyStateComponent } from '../../../../../../shared/empty-state/empty-state.component';
import { AuthService } from '../../../../../../../services/auth.service';
import { ClubService } from '../../../../../../../services/club.service';
import { TranslateService } from '@ngx-translate/core';
import { TestDialogsComponent } from '../test-dialogs/test-dialogs.component';
import { TestProtocolComponent } from '../test-protocol/test-protocol.component';
import { MENU_BELOW_END } from '../../../../../../../utils/menu-positions.util';
import { map, Observable } from 'rxjs';

import { IconComponent } from '../../../../../../shared/icon/icon.component';
import { DayPipe } from '../../../../../../shared/format/when.pipes';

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
    TestDialogsComponent,
    TestProtocolComponent,
    TranslatePipe,
    TestResultsTableComponent,
    EmptyStateComponent,
    LoadErrorComponent,
    DayPipe,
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
  readonly testPhase$ = this.testService.selectedTestPhase$;
  readonly iterationsPhase$ = this.testService.iterationsPhase$;
  readonly resultsPhase$ = this.testService.resultsPhase$;
  readonly currentUserId$: Observable<string | null> = this.authService.user$.pipe(
    map((u) => u?.id ?? null),
  );

  private readonly toasts = inject(ErrorToastService);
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

  async archive(test: ClubTestDetail): Promise<void> {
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
      .subscribe({
        next: () => {
          this.back.emit();
          this.toasts.show(
            this.translate.instant('CLUB_TESTS.ARCHIVED_TOAST', { name: test.name }),
            'success',
          );
        },
        error: () => undefined,
      });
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
