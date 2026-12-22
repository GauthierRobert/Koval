import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  model,
  OnInit,
  output,
  viewChild,
} from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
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
import { Race, RaceService } from '../../../../../services/race.service';
import { SportIconComponent } from '../../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../../utils/locale.util';
import { parseGoalDate, sportIcon } from '../../goal-utils';

import { IconComponent } from '../../../../shared/icon/icon.component';

interface SearchState {
  query: string;
  results: Race[];
  searching: boolean;
}

const MIN_QUERY = 2;

/** First step of the goal form: type-ahead search of the race catalog. */
@Component({
  selector: 'app-goal-race-search',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    DatePipe,
    FormsModule,
    RouterLink,
    TranslatePipe,
    SportIconComponent,
  ],
  templateUrl: './goal-race-search.component.html',
  styleUrl: './goal-race-search.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalRaceSearchComponent implements OnInit {
  private readonly raceService = inject(RaceService);
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  /** Kept by the parent so going back to this step shows the same search. */
  readonly query = model('');
  readonly picked = output<Race>();
  /** The race is not in the catalog: fill in the goal by hand. */
  readonly manual = output<void>();
  /** The user followed the "add it to the catalog" link: the dialog should close. */
  readonly leave = output<void>();

  readonly minQuery = MIN_QUERY;
  readonly locale = uiLocale();
  readonly sportIcon = sportIcon;
  readonly parseDate = parseGoalDate;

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
    this.query$.next(this.query());
  }

  onQueryChange(query: string): void {
    this.query.set(query);
    this.query$.next(query);
  }

  focus(): void {
    this.input()?.nativeElement.focus({ preventScroll: true });
  }
}
