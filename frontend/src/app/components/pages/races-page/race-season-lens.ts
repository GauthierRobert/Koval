import { computed, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { goalDate, RaceGoalService } from '../../../services/race-goal.service';
import { RaceMapPin } from '../../../services/race.service';
import {
  AssessableRace,
  assessRace,
  isPreparable,
  MapGoal,
  RaceMapMarker,
  SeasonMonth,
  seasonMonths,
  toMarkers,
} from './race-map/race-prep.utils';

/**
 * The races page seen through the athlete's season: their dated goals, the month picked on the
 * season strip and the "only races I can prepare for" switch. Provided by the page; the map, the
 * strip and the list all narrow through it, so they always agree.
 */
@Injectable()
export class RaceSeasonLens {
  /** Month picked on the season strip (`YYYY-MM`). */
  readonly month = signal<string | null>(null);
  /** Hide races too soon to train for (goals always stay). */
  readonly preparableOnly = signal(false);

  /** The athlete's dated goals, for goal flags, clash warnings and tune-ups. */
  readonly goals = toSignal(
    inject(RaceGoalService).goals$.pipe(
      map((goals) =>
        goals.flatMap((g): MapGoal[] => {
          const date = goalDate(g);
          if (!date) return [];
          const { raceId, title, priority, sport } = g;
          return [
            { raceId, title, date, priority, sport, distanceCategory: g.race?.distanceCategory },
          ];
        }),
      ),
    ),
    { initialValue: [] },
  );

  readonly active = computed(() => !!this.month() || this.preparableOnly());

  /** Whether a race of the list passes the month and the preparable switch. */
  readonly accepts = computed(() => {
    const month = this.month();
    const preparableOnly = this.preparableOnly();
    const goals = this.goals();
    return (race: AssessableRace) =>
      (!month || !!race.scheduledDate?.startsWith(month)) &&
      (!preparableOnly || isPreparable(assessRace(race, goals)));
  });

  /** Map pins with their training view, without the month (the strip shows every month). */
  markers(pins: RaceMapPin[]): RaceMapMarker[] {
    const markers = toMarkers(pins, this.goals());
    return this.preparableOnly() ? markers.filter(isPreparable) : markers;
  }

  months(markers: RaceMapMarker[]): SeasonMonth[] {
    return seasonMonths(markers, this.goals());
  }

  inMonth(markers: RaceMapMarker[]): RaceMapMarker[] {
    const month = this.month();
    return month ? markers.filter((m) => m.scheduledDate?.startsWith(month)) : markers;
  }

  reset(): void {
    this.month.set(null);
    this.preparableOnly.set(false);
  }
}
