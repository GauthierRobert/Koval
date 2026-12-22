import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TranslateService } from '@ngx-translate/core';
import { finalize, Observable } from 'rxjs';
import { ClubDetail } from '../../../../../../../models/club.model';
import { ClubService } from '../../../../../../../services/club.service';
import {
  ClubTestDetail,
  ClubTestIteration,
  ClubTestResult,
  ClubTestService,
  RecordResultRequest,
  UpdateClubTestRequest,
} from '../../../../../../../services/club-test.service';
import { ErrorToastService } from '../../../../../../../services/error-toast.service';
import { toDateKey } from '../../../../../../../utils/date.utils';
import { ApplyReferencesConfirmModalComponent } from '../apply-references-confirm-modal/apply-references-confirm-modal.component';
import { NewPeriodModalComponent } from '../new-period-modal/new-period-modal.component';
import { ResultEntryModalComponent } from '../result-entry-modal/result-entry-modal.component';
import { TestFormModalComponent } from '../test-form-modal/test-form-modal.component';

/** Which dialog of a test is open, with what it edits. */
type TestDialog =
  | { kind: 'edit' }
  | { kind: 'period' }
  | { kind: 'result'; result: ClubTestResult | null }
  | { kind: 'apply'; result: ClubTestResult };

/** The dialogs of a club test, and sending what they hold. One is open at a time. */
@Component({
  selector: 'app-test-dialogs',
  standalone: true,
  imports: [
    AsyncPipe,
    ApplyReferencesConfirmModalComponent,
    NewPeriodModalComponent,
    ResultEntryModalComponent,
    TestFormModalComponent,
  ],
  templateUrl: './test-dialogs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestDialogsComponent {
  private readonly testService = inject(ClubTestService);
  private readonly translate = inject(TranslateService);
  private readonly toasts = inject(ErrorToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly announcer = inject(LiveAnnouncer);
  readonly members$ = inject(ClubService).allMembers$;

  readonly club = input.required<ClubDetail>();
  readonly test = input.required<ClubTestDetail>();
  readonly iterations = input.required<ClubTestIteration[]>();
  readonly iteration = input<ClubTestIteration>();
  readonly results = input.required<ClubTestResult[]>();
  readonly isCoach = input(false);
  readonly currentUserId = input<string | null>(null);

  readonly dialog = signal<TestDialog | null>(null);
  readonly saving = signal(false);
  /** Why the last save failed, shown in the dialog that is still open. */
  readonly saveError = signal<unknown>(null);

  open(dialog: TestDialog): void {
    this.saveError.set(null);
    this.dialog.set(dialog);
  }

  close(): void {
    this.dialog.set(null);
  }

  saveEdited(req: UpdateClubTestRequest): void {
    this.submit(this.testService.updateTest(this.club().id, this.test().id, req), () =>
      this.say('SAVED_SAID'),
    );
  }

  startPeriod(label: string): void {
    const startDate = toDateKey(new Date());
    this.submit(
      this.testService.startIteration(this.club().id, this.test().id, {
        label,
        startDate,
        endDate: null,
        closeCurrent: true,
      }),
      () => this.say('PERIOD_STARTED_SAID', { label }),
    );
  }

  saveResult(req: RecordResultRequest, iterationId: string): void {
    this.submit(
      this.testService.recordResult(this.club().id, this.test().id, iterationId, req),
      () => this.say('RESULT_SAVED_SAID'),
    );
  }

  applyReferences(ruleIds: string[], iterationId: string, result: ClubTestResult): void {
    this.submit(
      this.testService.applyReferences(
        this.club().id,
        this.test().id,
        iterationId,
        result.id,
        ruleIds,
      ),
      () => this.toasts.show(this.translate.instant('CLUB_TESTS.APPLIED_TOAST'), 'success'),
    );
  }

  /** The page behind the dialog shows the change; a screen reader hears it. */
  private say(key: string, params?: Record<string, string>): void {
    void this.announcer.announce(this.translate.instant(`CLUB_TESTS.${key}`, params));
  }

  /** Sends what a dialog holds: it closes once saved, and stays open with the reason if not. */
  private submit(request: Observable<unknown>, done: () => void = () => undefined): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.close();
          done();
        },
        error: (err: unknown) => this.saveError.set(err),
      });
  }
}
