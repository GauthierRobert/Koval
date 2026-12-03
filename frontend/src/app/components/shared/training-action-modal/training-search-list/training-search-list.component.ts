import { Component, ChangeDetectionStrategy, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Training, TRAINING_TYPE_COLORS, TrainingType } from '../../../../models/training.model';
import { SPORT_BANNER_COLORS } from '../../../../models/plan.model';
import { ClubGroup } from '../../../../services/club.service';

@Component({
  selector: 'app-training-search-list',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './training-search-list.component.html',
  styleUrl: './training-search-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingSearchListComponent {
  @Input() trainings: Training[] = [];
  @Input() selectedTrainingId: string | null = null;
  @Input() searchQuery = '';
  @Input() mode = '';
  @Input() availableGroups: ClubGroup[] = [];
  @Input() selectedGroupId = '';
  @Input() sessionAvailableGroups: ClubGroup[] = [];
  @Input() sessionShowNoGroupOption = true;
  @Input() loading = false;

  @Output() searchChange = new EventEmitter<string>();
  @Output() selectTraining = new EventEmitter<Training>();
  @Output() groupChange = new EventEmitter<string>();
  /** Double-click / Enter on an item: pick it and confirm in one go. */
  @Output() chooseTraining = new EventEmitter<Training>();

  /** Local sport filter; only offered when the library mixes sports. */
  sportFilter: string | null = null;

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
    return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}min`;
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

  sportColor(sport: string): { bg: string; border: string; text: string } {
    return (
      SPORT_BANNER_COLORS[sport] ?? {
        bg: 'rgba(255,157,0,0.15)',
        border: '#ff9d00',
        text: '#ff9d00',
      }
    );
  }

  getTypeColor(type: string): string {
    return TRAINING_TYPE_COLORS[type as TrainingType] || '#888';
  }
}
