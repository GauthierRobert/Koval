import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { take } from 'rxjs/operators';
import { TrainingService } from '../../../services/training.service';
import { Training } from '../../../models/training.model';
import { Group } from '../../../services/group.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { LoadPhase } from '../../../utils/loadable.util';
import { LoadErrorComponent } from '../load-error/load-error.component';
import { SaveErrorComponent } from '../save-error/save-error.component';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';

@Component({
  selector: 'app-share-training-modal',
  standalone: true,
  imports: [
    AsyncPipe,
    FormsModule,
    TranslatePipe,
    ModalShellComponent,
    LoadErrorComponent,
    SaveErrorComponent,
  ],
  templateUrl: './share-training-modal.component.html',
  styleUrl: './share-training-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShareTrainingModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() training: Training | null = null;
  /** Let the coach pick another workout than {@link training}. */
  @Input() choose = true;
  @Input() availableTags: Group[] = [];
  /** Whether {@link availableTags} is still on its way, or could not be loaded. */
  @Input() groupsPhase: LoadPhase = 'ready';
  @Output() retryGroups = new EventEmitter<void>();
  @Output() closed = new EventEmitter<void>();
  @Output() shared = new EventEmitter<Training>();

  private trainingService = inject(TrainingService);
  private toast = inject(ErrorToastService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  trainings$: Observable<Training[]> = this.trainingService.trainings$;
  readonly trainingsPhase$ = this.trainingService.trainingsPhase$;
  selectedTrainingId = '';
  readonly activeTraining = signal<Training | null>(null);
  readonly selectedTagIds = signal<string[]>([]);
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);
  /** Pressed too early: says what is missing next to it. */
  readonly attempted = signal(false);
  readonly sharedBefore = computed(() => !!this.activeTraining()?.groupIds?.length);
  readonly changed = computed(() => {
    const before = this.activeTraining()?.groupIds ?? [];
    const now = this.selectedTagIds();
    return before.length !== now.length || now.some((id) => !before.includes(id));
  });
  readonly action = computed(() =>
    !this.selectedTagIds().length && this.sharedBefore() ? 'STOP' : 'SHARE',
  );

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.saveError.set(null);
      this.attempted.set(false);
      if (this.choose) this.trainingService.loadAllTrainings({ refresh: true, silent: true });
      if (this.training) {
        this.activeTraining.set(this.training);
        this.selectedTrainingId = this.training.id;
        this.selectedTagIds.set([...(this.training.groupIds || [])]);
      } else {
        this.activeTraining.set(null);
        this.selectedTrainingId = '';
        this.selectedTagIds.set([]);
      }
    }
  }

  retryTrainings(): void {
    this.trainingService.loadAllTrainings({ refresh: true, silent: true });
  }

  onTrainingSelected(): void {
    this.trainings$.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((trainings) => {
      const active = trainings.find((t) => t.id === this.selectedTrainingId) || null;
      this.activeTraining.set(active);
      this.selectedTagIds.set([...(active?.groupIds || [])]);
    });
  }

  toggleTag(group: Group): void {
    this.selectedTagIds.update((ids) =>
      ids.includes(group.id) ? ids.filter((id) => id !== group.id) : [...ids, group.id],
    );
  }

  save(): void {
    const active = this.activeTraining();
    if (this.saving()) return;
    const ids = this.selectedTagIds();
    if (!active || (!ids.length && !this.sharedBefore())) {
      this.attempted.set(true);
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    this.trainingService
      .updateTrainingGroups(active.id, ids)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          const key = !ids.length ? 'STOPPED' : ids.length === 1 ? 'SHARED_ONE' : 'SHARED_MANY';
          this.toast.show(
            this.translate.instant('SHARE_TRAINING.' + key, {
              title: active.title,
              count: ids.length,
            }),
            'success',
          );
          this.shared.emit(updated);
          this.close();
        },
        error: (error) => {
          this.saving.set(false);
          this.saveError.set(error);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }
}
