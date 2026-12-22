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
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  map,
  Observable,
  of,
  startWith,
  switchMap,
} from 'rxjs';
import { Race, RaceService } from '../../../../../services/race.service';
import { RaceGoal, RaceGoalService } from '../../../../../services/race-goal.service';
import { LoadErrorComponent } from '../../../../shared/load-error/load-error.component';
import { SportIconComponent } from '../../../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../../../utils/locale.util';
import { parseGoalDate, sportIcon } from '../../goal-utils';

import { IconComponent } from '../../../../shared/icon/icon.component';

interface SearchState {
  query: string;
  results: Race[];
  status: 'idle' | 'searching' | 'failed' | 'done';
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
    LoadErrorComponent,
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
  /** The picked race already is one of the athlete's goals. */
  readonly existing = output<RaceGoal>();
  /** The race is not in the catalog: fill in the goal by hand. */
  readonly manual = output<void>();
  /** The user followed the "add it to the catalog" link: the dialog should close. */
  readonly leave = output<void>();

  readonly locale = uiLocale();
  readonly sportIcon = sportIcon;
  readonly parseDate = parseGoalDate;

  /** Goals by race: the server refuses a second goal for the same race. */
  readonly goalByRace$ = inject(RaceGoalService).goals$.pipe(
    map((goals) => new Map(goals.map((goal) => [goal.raceId ?? '', goal]))),
  );

  private readonly query$ = new BehaviorSubject<string>('');
  private readonly retry$ = new BehaviorSubject<void>(undefined);
  readonly search$: Observable<SearchState> = combineLatest([
    this.query$.pipe(
      map((q) => q.trim()),
      debounceTime(250),
      distinctUntilChanged(),
    ),
    this.retry$,
  ]).pipe(
    switchMap(([query]) => {
      const state = (status: SearchState['status'], results: Race[] = []): SearchState => ({
        query,
        results,
        status,
      });
      if (query.length < MIN_QUERY) return of(state('idle'));
      return this.raceService.searchRaces(query, undefined, undefined, true).pipe(
        map((results) => state('done', results)),
        // Failed is not "no such race": that would send the user to add one that exists.
        catchError(() => of(state('failed'))),
        startWith(state('searching')),
      );
    }),
  );

  ngOnInit(): void {
    this.query$.next(this.query());
  }

  onQueryChange(query: string): void {
    this.query.set(query);
    this.query$.next(query);
  }

  retry(): void {
    this.retry$.next();
  }

  pick(race: Race, goal: RaceGoal | undefined): void {
    if (goal) this.existing.emit(goal);
    else this.picked.emit(race);
  }

  focus(): void {
    this.input()?.nativeElement.focus({ preventScroll: true });
  }
}
