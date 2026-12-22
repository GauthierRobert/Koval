import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AsyncPipe, DatePipe, Location } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, Observable, of } from 'rxjs';
import { catchError, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import { RaceBriefing, RaceService } from '../../../services/race.service';
import { SportIconComponent } from '../../shared/sport-icon/sport-icon.component';
import { uiLocale } from '../../../utils/locale.util';
import { raceSportIcon } from '../races-page/races-page.utils';
import { placeName } from '../races-page/country-name';
import { daysUntil } from './briefing-utils';
import { BriefingCourseComponent } from './briefing-course/briefing-course.component';
import { BriefingWeatherComponent } from './briefing-weather/briefing-weather.component';
import { BriefingZonesComponent } from './briefing-zones/briefing-zones.component';
import { BriefingGearComponent } from './briefing-gear/briefing-gear.component';

import { IconComponent } from '../../shared/icon/icon.component';

interface BriefingState {
  briefing: RaceBriefing | null;
  /** The race exists as far as we know: the briefing did not load, so offer another try. */
  retry: boolean;
  /** Days to race day; null without a date or once the race is over. */
  countdown: number | null;
}

/**
 * Race-day briefing: everything the athlete needs on one page (course, forecast,
 * zones, packing list), readable on a phone and printable as an A4 sheet.
 *
 * Sections degrade gracefully: missing GPX hides the course, races outside the
 * forecast window show the backend's note, no zone systems hide the zones.
 */
@Component({
  selector: 'app-race-briefing',
  standalone: true,
  imports: [
    IconComponent,
    AsyncPipe,
    DatePipe,
    RouterLink,
    TranslatePipe,
    SportIconComponent,
    BriefingCourseComponent,
    BriefingWeatherComponent,
    BriefingZonesComponent,
    BriefingGearComponent,
  ],
  templateUrl: './race-briefing.component.html',
  styleUrl: './race-briefing.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceBriefingComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly raceService = inject(RaceService);
  private readonly location = inject(Location);

  readonly locale = uiLocale;
  readonly sportIcon = raceSportIcon;
  readonly placeName = placeName;
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  readonly state$: Observable<BriefingState | null> = combineLatest([
    this.route.paramMap,
    this.reload$,
  ]).pipe(
    switchMap(([p]) => {
      const id = p.get('id');
      if (!id) return of<BriefingState>({ briefing: null, retry: false, countdown: null });
      return this.raceService.getBriefing(id).pipe(
        map((briefing): BriefingState => {
          const days = daysUntil(briefing.race.scheduledDate);
          return { briefing, retry: false, countdown: days !== null && days >= 0 ? days : null };
        }),
        catchError((err: HttpErrorResponse) =>
          of<BriefingState>({ briefing: null, retry: err.status !== 404, countdown: null }),
        ),
        startWith(null),
      );
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  retry(): void {
    this.reload$.next();
  }

  print(): void {
    window.print();
  }

  back(): void {
    this.location.back();
  }
}
