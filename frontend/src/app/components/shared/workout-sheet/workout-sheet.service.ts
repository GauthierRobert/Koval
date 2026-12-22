import { inject, Injectable } from '@angular/core';
import { combineLatest, map, Observable } from 'rxjs';
import { Training } from '../../../models/training.model';
import { AuthService, User } from '../../../services/auth.service';
import { DurationEstimationService } from '../../../services/duration-estimation.service';
import { ZoneClassificationService } from '../../../services/zone-classification.service';
import { ZoneSystem } from '../../../services/zone';
import { withRamps } from '../block-helpers/block-helpers';
import { WorkoutSheet } from './workout-sheet.model';
import { buildWorkoutSheet } from './workout-sheet.utils';

/** Builds the sport-aware workout sheet from a training, its zone system and the athlete. */
@Injectable({ providedIn: 'root' })
export class WorkoutSheetService {
  private auth = inject(AuthService);
  private duration = inject(DurationEstimationService);
  private zones = inject(ZoneClassificationService);

  sheetFor$(
    training$: Observable<Training | null>,
    zoneSystem$: Observable<ZoneSystem | null>,
  ): Observable<WorkoutSheet | null> {
    return combineLatest([training$, zoneSystem$, this.auth.user$]).pipe(
      map(([training, zoneSystem, user]) =>
        training ? this.build(training, zoneSystem, user) : null,
      ),
    );
  }

  build(training: Training, zoneSystem: ZoneSystem | null, user: User | null): WorkoutSheet {
    return buildWorkoutSheet(
      { ...training, blocks: withRamps(training.blocks) },
      {
        user,
        estimate: (block, sport) => {
          // A brick leg is estimated as a training of the leg's sport; its zone system does not apply.
          const own = sport === training.sportType;
          const t = own ? training : { ...training, sportType: sport };
          const zs = own ? zoneSystem : null;
          return {
            seconds: this.duration.estimateDuration(block, t, zs),
            meters: this.duration.estimateDistance(block, t, zs),
          };
        },
        zoneOf: (percent, sport) => {
          if (percent <= 0) return null;
          const zones =
            zoneSystem?.sportType === sport
              ? zoneSystem.zones
              : this.zones.defaultZonesBySport[sport];
          const index = this.zones.classifyZone(percent, zones);
          return zones[index]?.label ?? null;
        },
      },
    );
  }
}
