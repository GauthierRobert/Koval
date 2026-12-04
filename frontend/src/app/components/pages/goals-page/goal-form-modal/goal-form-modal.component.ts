import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { A11yModule } from '@angular/cdk/a11y';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  BehaviorSubject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  map,
  Observable,
  of,
  startWith,
  switchMap,
} from 'rxjs';
import { RaceGoal, RaceGoalService } from '../../../../services/race-goal.service';
import { Race, RaceService } from '../../../../services/race.service';
import { ModalShellComponent } from '../../../shared/modal-shell/modal-shell.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../utils/locale.util';
import { GOAL_PRIORITIES, GOAL_SPORTS, parseGoalDate, sportIcon } from '../goal-utils';

interface SearchState {
  query: string;
  results: Race[];
  searching: boolean;
}

const MIN_QUERY = 2;

/** Two-step goal form: pick a race from the catalog, then set priority, target and notes. */
@Component({
  selector: 'app-goal-form-modal',
  standalone: true,
  imports: [
    A11yModule,
    AsyncPipe,
    DatePipe,
    FormsModule,
    RouterLink,
    TranslatePipe,
    ModalShellComponent,
    SportIconComponent,
  ],
  templateUrl: './goal-form-modal.component.html',
  styleUrl: './goal-form-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalFormModalComponent implements OnInit {
  private readonly raceGoalService = inject(RaceGoalService);
  private readonly raceService = inject(RaceService);
  private readonly translate = inject(TranslateService);

  readonly goal = input<RaceGoal | null>(null);
  readonly race = input<Race | null>(null);
  readonly closed = output<void>();

  readonly sports = GOAL_SPORTS;
  readonly priorities = GOAL_PRIORITIES;
  readonly minQuery = MIN_QUERY;
  readonly locale = uiLocale();
  readonly sportIcon = sportIcon;
  readonly parseDate = parseGoalDate;

  readonly step = signal<'search' | 'details'>('search');
  readonly selectedRace = signal<Race | null>(null);
  readonly isEditing = computed(() => !!this.goal());
  readonly saving$ = new BehaviorSubject(false);

  form: Partial<RaceGoal> = { sport: 'CYCLING', priority: 'A' };
  query = '';

  private readonly query$ = new BehaviorSubject<string>('');
  readonly search$: Observable<SearchState> = this.query$.pipe(
    map((q) => q.trim()),
    debounceTime(250),
    distinctUntilChanged(),
    switchMap((q) =>
      q.length < MIN_QUERY
        ? of({ query: q, results: [], searching: false })
        : this.raceService.searchRaces(q).pipe(
            // A failed search must not kill the typeahead stream.
            catchError(() => of([] as Race[])),
            map((results) => ({ query: q, results, searching: false })),
            startWith({ query: q, results: [] as Race[], searching: true }),
          ),
    ),
  );

  ngOnInit(): void {
    const goal = this.goal();
    if (goal) {
      this.form = { ...goal };
      this.selectedRace.set(goal.race ?? null);
      this.step.set('details');
    } else if (this.race()) {
      this.selectRace(this.race()!);
    }
  }

  get title(): string {
    if (this.isEditing()) return this.translate.instant('GOALS.MODAL_EDIT_TITLE');
    return this.translate.instant(
      this.step() === 'search' ? 'GOALS.MODAL_FIND_RACE_TITLE' : 'GOALS.MODAL_GOAL_DETAILS_TITLE',
    );
  }

  onQueryChange(query: string): void {
    this.query$.next(query);
  }

  selectRace(race: Race): void {
    this.selectedRace.set(race);
    this.form = {
      ...this.form,
      raceId: race.id,
      title: race.title,
      sport: (GOAL_SPORTS as string[]).includes(race.sport)
        ? (race.sport as RaceGoal['sport'])
        : 'OTHER',
      location: race.location ?? this.form.location,
      distance: race.distance ?? this.form.distance,
    };
    this.step.set('details');
  }

  backToSearch(): void {
    this.step.set('search');
  }

  save(): void {
    if (!this.form.title?.trim() || this.saving$.value) return;
    this.saving$.next(true);
    const goal = this.goal();
    const request$ = goal
      ? this.raceGoalService.updateGoal(goal.id, this.form)
      : this.raceGoalService.createGoal(this.form);
    request$.subscribe({
      next: () => {
        this.saving$.next(false);
        this.closed.emit();
      },
      error: () => this.saving$.next(false),
    });
  }

  remove(): void {
    const goal = this.goal();
    if (!goal) return;
    if (confirm(this.translate.instant('GOALS.DELETE_CONFIRM', { title: goal.title }))) {
      this.raceGoalService.deleteGoal(goal.id);
      this.closed.emit();
    }
  }
}
