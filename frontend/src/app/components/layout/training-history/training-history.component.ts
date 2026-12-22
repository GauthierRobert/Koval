import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  HostBinding,
  inject,
  Input,
  Output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SportIconComponent } from '../../shared/sport-icon/sport-icon.component';
import { TrainingFilterService } from '../../../services/training-filter.service';
import { TrainingService } from '../../../services/training.service';
import {
  SPORT_OPTIONS,
  SportFilter,
  Training,
  TRAINING_TYPE_COLORS,
  TrainingType,
} from '../../../models/training.model';
import { combineLatest } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { TrainingFilterSheetComponent } from './training-filter-sheet/training-filter-sheet.component';

/** An applied filter shown as a removable chip under the search field. */
export interface ActiveFilterChip {
  kind: 'source' | 'favorites' | 'group' | 'type' | 'tag';
  value: string;
  /** Translation key, or plain text for user-defined names. */
  label: string;
  color?: string;
}

export interface TrainingListSection {
  /** Translation key of the section heading; null renders no heading. */
  labelKey: string | null;
  items: Training[];
}
import { HistoryService } from '../../../services/history.service';
import { TranslatePipe } from '@ngx-translate/core';
import { TrainingListItemComponent } from './training-list-item/training-list-item.component';

import { IconComponent } from '../../shared/icon/icon.component';
import { InfiniteScrollDirective } from '../../shared/infinite-scroll/infinite-scroll.directive';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { EmptyStateComponent } from '../../shared/empty-state/empty-state.component';
import { NewWorkoutButtonComponent } from './new-workout-button/new-workout-button.component';
import { KeepFocusDirective } from '../../shared/keep-focus/keep-focus.directive';
import { CountKeyPipe } from '../../shared/format/count-key.pipe';

@Component({
  selector: 'app-training-history',
  standalone: true,
  imports: [
    CountKeyPipe,
    KeepFocusDirective,
    IconComponent,
    CommonModule,
    RouterLink,
    SportIconComponent,
    TranslatePipe,
    TrainingFilterSheetComponent,
    TrainingListItemComponent,
    InfiniteScrollDirective,
    EmptyStateComponent,
    LoadErrorComponent,
    NewWorkoutButtonComponent,
  ],
  templateUrl: './training-history.component.html',
  styleUrl: './training-history.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingHistoryComponent {
  private filterService = inject(TrainingFilterService);
  private trainingService = inject(TrainingService);
  private historyService = inject(HistoryService);
  private route = inject(ActivatedRoute);

  /** The library is the whole page (no workout open): labelled controls and a grid of cards. */
  @Input() @HostBinding('class.wide') wide = false;

  /** The library could not be loaded, and nothing of it is on screen. */
  readonly failed$ = this.trainingService.trainingsPhase$.pipe(map((phase) => phase === 'failed'));
  @Output() retry = new EventEmitter<void>();

  /** "Create with AI" lives in the page (it owns the modal). */
  @Output() createWithAi = new EventEmitter<void>();
  /** Opens the "import workouts from text" dialog. */
  @Output() importWorkouts = new EventEmitter<void>();

  /** Highlight the row whose id is in the URL — the route is the source of truth. */
  activeTrainingId$ = this.route.paramMap.pipe(map((p) => p.get('id')));
  filteredCount$ = this.filterService.filteredCount$;
  activeContext$ = this.filterService.activeContext$;
  activeSport$ = this.filterService.activeSportFilter$;
  search$ = this.filterService.search$;
  hasActiveFilters$ = this.filterService.hasActiveFilters$;

  /** First load of the personal library: placeholders instead of the "no workouts" state. */
  listLoading$ = combineLatest([
    this.trainingService.trainingsLoading$,
    this.trainingService.trainings$,
    this.activeContext$,
  ]).pipe(map(([loading, list, context]) => loading && !list.length && context === 'mine'));

  /** Paging of the personal library (received workouts are not paged). */
  hasMore$ = this.trainingService.hasMoreTrainings$;
  loadingMore$ = this.trainingService.loadingMoreTrainings$;
  loadedCount$ = this.trainingService.trainings$.pipe(map((list) => list.length));

  readonly sportOptions = SPORT_OPTIONS;

  constructor() {
    // Search and filters only see loaded rows: pull the rest of the library while they narrow it.
    this.hasActiveFilters$
      .pipe(filter(Boolean), takeUntilDestroyed())
      .subscribe(() => this.trainingService.loadAllTrainings({ silent: true }));
  }

  loadMore(): void {
    this.trainingService.loadMoreTrainings();
  }
  filtersOpen = false;

  /** Favorites pinned in their own section; everything else below. */
  sections$ = this.filterService.filteredTrainings$.pipe(
    map((list): TrainingListSection[] => {
      const favorites = list.filter((t) => t.favorite);
      if (favorites.length === 0 || favorites.length === list.length) {
        return list.length ? [{ labelKey: null, items: list }] : [];
      }
      return [
        { labelKey: 'TRAINING_TAGS.FILTER_FAVORITES', items: favorites },
        { labelKey: 'WORKOUT_SELECTION.SECTION_ALL', items: list.filter((t) => !t.favorite) },
      ];
    }),
  );

  /** Filters set in the filter sheet (sport and search have their own controls). */
  activeChips$ = combineLatest([
    this.filterService.activeContext$,
    this.filterService.favoritesOnly$,
    this.filterService.activeTagFilter$,
    this.filterService.activeTypeFilter$,
    this.filterService.activeUserTags$,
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

  openFilters(): void {
    // Tag and favorite counts in the sheet cover the whole library.
    this.trainingService.loadAllTrainings({ silent: true });
    this.filtersOpen = true;
  }

  closeFilters(): void {
    this.filtersOpen = false;
  }

  onSportSelect(sport: SportFilter): void {
    // The service toggles: re-selecting the active sport clears it, same as "All".
    this.filterService.setSportFilter(sport);
  }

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

  onSearch(value: string): void {
    this.filterService.setSearch(value);
  }

  clearFilters(): void {
    this.filterService.clearFilters();
  }

  /** Rows are router links; only clear any history session still shown in the detail. */
  onSelect(): void {
    this.historyService.selectSession(null);
  }
}
