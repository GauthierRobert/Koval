import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { HttpContext } from '@angular/common/http';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, finalize, map, Subject } from 'rxjs';
import { SILENT_ERRORS } from '../../../../interceptors/error.interceptor';
import { Training } from '../../../../models/training.model';
import { AuthService } from '../../../../services/auth.service';
import { ExportService } from '../../../../services/export.service';
import { GroupService } from '../../../../services/group.service';
import { NolioSyncService } from '../../../../services/nolio-sync.service';
import { TrainingService } from '../../../../services/training.service';
import { WorkoutExecutionService } from '../../../../services/workout-execution.service';
import {
  LibraryProviderId,
  libraryProviders,
  SYNC_PROVIDER_NAMES,
  WorkoutSyncService,
} from '../../../../services/workout-sync.service';
import { loadState } from '../../../../utils/load-state.util';
import { MENU_BELOW_END } from '../../../../utils/menu-positions.util';
import { ConfirmDialogService } from '../../confirm-dialog/confirm-dialog.service';
import { IconComponent } from '../../icon/icon.component';
import { ShareTrainingModalComponent } from '../../share-training-modal/share-training-modal.component';
import { TrainingActionModalComponent } from '../../training-action-modal/training-action-modal.component';

/** What can be done with a workout: schedule, ride, edit, and the rest behind the ⋯ menu. */
@Component({
  selector: 'app-workout-actions',
  standalone: true,
  imports: [
    AsyncPipe,
    TranslatePipe,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    IconComponent,
    ShareTrainingModalComponent,
    TrainingActionModalComponent,
  ],
  templateUrl: './workout-actions.component.html',
  styleUrl: './workout-actions.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutActionsComponent {
  private trainingService = inject(TrainingService);
  private executionService = inject(WorkoutExecutionService);
  private authService = inject(AuthService);
  private confirmDialog = inject(ConfirmDialogService);
  private workoutSync = inject(WorkoutSyncService);
  private exportService = inject(ExportService);
  private groupService = inject(GroupService);
  private router = inject(Router);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  protected nolioSync = inject(NolioSyncService);

  readonly training = input.required<Training>();
  /** The workout after a push to Nolio, with its new sync status. */
  readonly nolioPushed = output<Training>();

  private readonly user = toSignal(this.authService.user$, { initialValue: null });
  readonly owner = computed(() => !!this.user() && this.training().createdBy === this.user()?.id);
  readonly canShare = computed(() => this.owner() && this.user()?.role === 'COACH');
  readonly canPushToNolio = computed(
    () => this.owner() && !!this.user()?.linkedAccounts?.nolioWrite,
  );

  readonly menuPosition = MENU_BELOW_END;
  readonly scheduling = signal(false);
  readonly duplicating = signal(false);

  /** Apps the workout can be sent to as is, without planning it ("Send to …" menu items). */
  readonly sendProviders$ = combineLatest([
    this.authService.user$,
    toObservable(this.training),
  ]).pipe(map(([user, training]) => libraryProviders(user, training.sportType)));
  /** App the workout is being sent to. */
  readonly sendingTo = signal<LibraryProviderId | null>(null);
  readonly providerNames = SYNC_PROVIDER_NAMES;

  readonly sharing = signal(false);
  readonly retryGroups$ = new Subject<void>();
  /** The coach's groups, read when the share dialog opens; it says itself when that failed. */
  readonly shareGroups$ = loadState(
    () => this.groupService.getGroups(new HttpContext().set(SILENT_ERRORS, true)),
    this.retryGroups$,
  );
  /** The workout as last shared, so that reopening the dialog shows the new groups. */
  readonly shareable = linkedSignal(() => this.training());

  startWorkout(): void {
    this.executionService.startWorkout(this.training());
  }

  edit(): void {
    this.router.navigate(['/trainings', this.training().id, 'edit']);
  }

  /** Copy the workout into the user's library and open the copy in the builder. */
  duplicateAndEdit(): void {
    if (this.duplicating()) return;
    this.duplicating.set(true);
    this.trainingService
      .duplicateTraining(this.training().id)
      .pipe(
        finalize(() => this.duplicating.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (copy) => this.router.navigate(['/trainings', copy.id, 'edit']),
        error: () => undefined, // surfaced by the error interceptor
      });
  }

  async deleteTraining(): Promise<void> {
    const { id, title } = this.training();
    const confirmed = await this.confirmDialog.ask({
      title: this.translate.instant('WORKOUT_VIZ.CONFIRM_DELETE_TITLE'),
      message: this.translate.instant('WORKOUT_VIZ.CONFIRM_DELETE', { title }),
      confirmLabel: this.translate.instant('WORKOUT_VIZ.CONFIRM_DELETE_BTN'),
      danger: true,
    });
    if (!confirmed) return;
    this.trainingService
      .deleteTraining(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.trainingService.selectTraining(null);
          this.router.navigate(['/trainings']);
        },
        error: () => undefined, // surfaced by the error interceptor
      });
  }

  /** Puts the workout in the app's own library, without planning it. */
  sendToApp(provider: LibraryProviderId): void {
    if (this.sendingTo()) return;
    this.sendingTo.set(provider);
    this.workoutSync
      .sendToLibrary(this.training().id, provider)
      .pipe(
        finalize(() => this.sendingTo.set(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ error: () => undefined }); // surfaced by the error interceptor
  }

  pushToNolio(): void {
    this.nolioSync
      .pushTraining(this.training().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.nolioPushed.emit(updated),
        error: () => undefined, // surfaced by the error interceptor
      });
  }

  exportToZwift(): void {
    this.exportService.exportToZwift(this.training());
  }

  exportToJSON(): void {
    this.exportService.exportToJSON(this.training());
  }
}
