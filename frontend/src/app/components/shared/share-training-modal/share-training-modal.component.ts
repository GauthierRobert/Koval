import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { take } from 'rxjs/operators';
import { TrainingService } from '../../../services/training.service';
import { Training } from '../../../models/training.model';
import { Group } from '../../../services/group.service';
import { ModalShellComponent } from '../modal-shell/modal-shell.component';

@Component({
  selector: 'app-share-training-modal',
  standalone: true,
  imports: [AsyncPipe, FormsModule, TranslatePipe, ModalShellComponent],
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
  @Output() closed = new EventEmitter<void>();
  @Output() shared = new EventEmitter<Training>();

  private trainingService = inject(TrainingService);
  private destroyRef = inject(DestroyRef);

  trainings$: Observable<Training[]> = this.trainingService.trainings$;
  selectedTrainingId = '';
  readonly activeTraining = signal<Training | null>(null);
  readonly selectedTagIds = signal<string[]>([]);
  readonly saving = signal(false);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      if (this.choose) this.trainingService.loadAllTrainings({ refresh: true });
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
    if (!active) return;
    this.saving.set(true);
    this.trainingService
      .updateTrainingGroups(active.id, this.selectedTagIds())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.shared.emit(updated);
          this.close();
        },
        error: () => {
          this.saving.set(false);
        },
      });
  }

  close(): void {
    this.closed.emit();
  }
}
