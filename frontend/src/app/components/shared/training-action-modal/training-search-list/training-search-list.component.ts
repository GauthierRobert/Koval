import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Training } from '../../../../models/training.model';
import { ClubGroup } from '../../../../services/club.service';
import { LoadPhase } from '../../../../utils/loadable.util';
import { LoadErrorComponent } from '../../load-error/load-error.component';
import { EmptyStateComponent } from '../../empty-state/empty-state.component';
import { SportIconComponent } from '../../sport-icon/sport-icon.component';

@Component({
  selector: 'app-training-search-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    EmptyStateComponent,
    LoadErrorComponent,
    SportIconComponent,
  ],
  templateUrl: './training-search-list.component.html',
  styleUrl: './training-search-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingSearchListComponent {
  @Input() trainings: Training[] = [];
  @Input() selectedTrainingId: string | null = null;
  /** Workout the dialog was opened for: shown alone until the user asks for another one. */
  @Input() pinnedTrainingId?: string;
  @Input() searchQuery = '';
  @Input() mode = '';
  @Input() availableGroups: ClubGroup[] = [];
  @Input() selectedGroupId = '';
  @Input() sessionAvailableGroups: ClubGroup[] = [];
  @Input() sessionShowNoGroupOption = true;
  @Input() loading = false;
  /** Loading the library: "empty" is only said once it is `ready`. */
  @Input() library: LoadPhase = 'ready';
  /** Confirming was tried without a workout. */
  @Input() missing = false;

  @Output() searchChange = new EventEmitter<string>();
  @Output() retry = new EventEmitter<void>();
  @Output() selectTraining = new EventEmitter<Training>();
  @Output() groupChange = new EventEmitter<string>();
  /** Double-click / Enter on an item: pick it and confirm in one go. */
  @Output() chooseTraining = new EventEmitter<Training>();

  readonly changing = signal(false);

  /** Local sport filter; only offered when the library mixes sports. */
  sportFilter: string | null = null;

  get pinned(): Training | undefined {
    if (this.changing() || !this.pinnedTrainingId) return undefined;
    return this.trainings.find((t) => t.id === this.pinnedTrainingId);
  }

  get sports(): string[] {
    return [...new Set(this.trainings.map((t) => t.sportType).filter(Boolean))];
  }

  get filteredTrainings(): Training[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.trainings.filter(
      (t) =>
        (!this.sportFilter || t.sportType === this.sportFilter) &&
        (!q || t.title?.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q)),
    );
  }

  formatDuration(sec: number | undefined): string {
    if (!sec) return '';
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
  }

  onChoose(t: Training): void {
    this.selectTraining.emit(t);
    this.chooseTraining.emit(t);
  }

  onSearchChange(value: string): void {
    this.searchChange.emit(value);
  }

  onSelectTraining(t: Training): void {
    this.selectTraining.emit(t);
  }

  onGroupChange(value: string): void {
    this.groupChange.emit(value);
  }
}
