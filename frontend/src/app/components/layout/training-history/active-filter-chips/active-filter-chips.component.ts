import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { combineLatest, map, Observable } from 'rxjs';
import { TRAINING_TYPE_COLORS, TrainingType } from '../../../../models/training.model';
import { TrainingFilterService } from '../../../../services/training-filter.service';

/** An applied filter shown as a removable chip under the search field. */
export interface ActiveFilterChip {
  kind: 'source' | 'favorites' | 'group' | 'type' | 'tag';
  value: string;
  /** Translation key, or plain text for user-defined names. */
  label: string;
  color?: string;
}

/** Filters set in the filter sheet (sport and search have their own controls). */
export function activeFilterChips(filters: TrainingFilterService): Observable<ActiveFilterChip[]> {
  return combineLatest([
    filters.activeContext$,
    filters.favoritesOnly$,
    filters.activeTagFilter$,
    filters.activeTypeFilter$,
    filters.activeUserTags$,
  ]).pipe(
    map(([context, favoritesOnly, group, type, userTags]) => {
      const chips: ActiveFilterChip[] = [];
      if (context !== 'mine') chips.push({ kind: 'source', value: context, label: context });
      if (context === 'mine' && favoritesOnly) {
        chips.push({ kind: 'favorites', value: '', label: 'TRAINING_TAGS.FILTER_FAVORITES' });
      }
      if (context === 'mine' && group && group !== '__mine__') {
        chips.push({ kind: 'group', value: group, label: group });
      }
      if (type) {
        chips.push({
          kind: 'type',
          value: type,
          label: `TRAINING_TYPE.${type}`,
          color: TRAINING_TYPE_COLORS[type] || 'var(--text-muted)',
        });
      }
      if (context === 'mine') {
        userTags.forEach((tag) => chips.push({ kind: 'tag', value: tag, label: `#${tag}` }));
      }
      return chips;
    }),
  );
}

/** The filters applied to the library, each removable with one tap. */
@Component({
  selector: 'app-active-filter-chips',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './active-filter-chips.component.html',
  styleUrl: './active-filter-chips.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActiveFilterChipsComponent {
  private readonly filterService = inject(TrainingFilterService);

  readonly chips = input.required<ActiveFilterChip[]>();

  removeChip(chip: ActiveFilterChip): void {
    switch (chip.kind) {
      case 'source':
        this.filterService.setContext('mine');
        break;
      case 'favorites':
        this.filterService.setFavoritesOnly(false);
        break;
      case 'group':
        this.filterService.setTagFilter('__mine__');
        break;
      case 'type':
        this.filterService.setTypeFilter(chip.value as TrainingType);
        break;
      case 'tag':
        this.filterService.toggleUserTag(chip.value);
        break;
    }
  }

  clearFilters(): void {
    this.filterService.clearFilters();
  }
}
