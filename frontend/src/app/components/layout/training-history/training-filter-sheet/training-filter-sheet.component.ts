import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  HostListener,
  inject,
  Input,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { TrainingService } from '../../../../services/training.service';
import { TrainingFilterService } from '../../../../services/training-filter.service';
import {
  TRAINING_TYPE_COLORS,
  TRAINING_TYPES,
  TrainingType,
} from '../../../../models/training.model';
import {
  FilterPillOption,
  FilterPillsComponent,
} from '../../../shared/filter-pills/filter-pills.component';

/**
 * Every secondary filter of the workout library (source, favorites, groups, type, tags).
 * Desktop: an inline section of the library panel. Phones: a bottom sheet — all pills wrap,
 * nothing scrolls sideways.
 */
@Component({
  selector: 'app-training-filter-sheet',
  standalone: true,
  imports: [CommonModule, TranslatePipe, FilterPillsComponent, A11yModule],
  templateUrl: './training-filter-sheet.component.html',
  styleUrl: './training-filter-sheet.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingFilterSheetComponent {
  private trainingService = inject(TrainingService);
  filterService = inject(TrainingFilterService);

  @Input() open = false;
  @Input() resultCount = 0;
  @Input() activeCount = 0;
  @Output() closed = new EventEmitter<void>();

  readonly emptyTagSet = new Set<string>();

  sourceOptions$: Observable<FilterPillOption[]> = this.trainingService.receivedTrainings$.pipe(
    map((received) => {
      const origins = new Set<string>();
      received.forEach((r) => r.originName && origins.add(r.originName));
      return [
        { label: 'WORKOUT_SELECTION.SOURCE_MY_TRAININGS', value: 'mine' },
        ...[...origins].map((name) => ({ label: name, value: name })),
      ];
    }),
  );

  groupOptions$: Observable<FilterPillOption[]> = this.filterService.availableTags$.pipe(
    map((tags) => [
      { label: 'WORKOUT_SELECTION.TAG_MY_WORKOUTS', value: '__mine__' },
      ...tags.map((tag) => ({ label: tag, value: tag })),
    ]),
  );

  readonly typeOptions: FilterPillOption[] = TRAINING_TYPES.map((t) => ({
    label: `TRAINING_TYPE.${t}`,
    value: t,
    color: TRAINING_TYPE_COLORS[t] || 'var(--text-muted)',
  }));

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open) this.closed.emit();
  }

  onContextChange(value: string | null): void {
    if (value) this.filterService.setContext(value);
  }

  onGroupChange(value: string | null): void {
    if (value) this.filterService.setTagFilter(value);
  }

  onTypeChange(value: string | null): void {
    if (value) this.filterService.setTypeFilter(value as TrainingType);
  }

  isTagActive(tag: string, active: Set<string> | null): boolean {
    return !!active?.has(tag);
  }
}
