import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  OnChanges,
  SimpleChanges,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingSearchListComponent } from '../../../shared/training-action-modal/training-search-list/training-search-list.component';
import { Training } from '../../../../models/training.model';
import { DayOfWeek } from '../../../../models/plan.model';
import { LoadPhase } from '../../../../utils/loadable.util';
import { LoadErrorComponent } from '../../../shared/load-error/load-error.component';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';

@Component({
  selector: 'app-workout-picker-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    LoadErrorComponent,
    TrainingSearchListComponent,
    ModalShellComponent,
  ],
  templateUrl: './workout-picker-modal.component.html',
  styleUrl: './workout-picker-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkoutPickerModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() weekNumber = 1;
  @Input() dayOfWeek: DayOfWeek = 'MONDAY';
  @Input() trainings: Training[] = [];
  @Input() library: LoadPhase = 'ready';
  @Input() currentTrainingId?: string;
  @Input() currentNotes?: string;

  @Output() confirmed = new EventEmitter<{ trainingId: string; notes: string } | null>();
  @Output() closed = new EventEmitter<void>();
  @Output() retryLibrary = new EventEmitter<void>();

  searchQuery = '';
  selectedTrainingId: string | null = null;
  notes = '';
  showNotes = false;
  /** Confirmed with nothing chosen. */
  nothingChosen = false;

  /** Opening starts over; the library arriving meanwhile must not undo a choice or a note. */
  ngOnChanges(changes: SimpleChanges): void {
    if (this.isOpen && changes['isOpen']) {
      this.selectedTrainingId = this.currentTrainingId ?? null;
      this.notes = this.currentNotes ?? '';
      this.showNotes = !!this.notes;
      this.searchQuery = '';
      this.nothingChosen = false;
    }
  }

  onSearchChange(query: string): void {
    this.searchQuery = query;
  }

  onSelectTraining(training: Training): void {
    this.selectedTrainingId = training.id;
    this.nothingChosen = false;
  }

  /** Double-click / Enter on a workout: pick it and close in one step. */
  onChooseTraining(training: Training): void {
    this.selectedTrainingId = training.id;
    this.confirm();
  }

  confirm(): void {
    if (!this.selectedTrainingId) {
      this.nothingChosen = true;
      return;
    }
    this.confirmed.emit({ trainingId: this.selectedTrainingId, notes: this.notes });
    this.close();
  }

  removeWorkout(): void {
    this.confirmed.emit(null);
    this.close();
  }

  close(): void {
    this.closed.emit();
  }
}
