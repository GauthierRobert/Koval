import { inject, Injectable } from '@angular/core';
import { flattenElements, Training, WorkoutBlock } from '../../../models/training.model';
import { DurationEstimationService } from '../../../services/duration-estimation.service';
import {
  blockColorIntensity,
  ZoneClassificationService,
} from '../../../services/zone-classification.service';
import { ZoneSystem } from '../../../services/zone';
import { normalizeSport, withRamps } from '../block-helpers/block-helpers';
import { formatTotalSeconds } from './workout-visualization.utils';
import { ZoneShare, zoneShares } from './zone-shares.util';

/** Duration + zone-distribution summary, derived from the training and its zone system. */
export interface WorkoutVizStats {
  totalDuration: string;
  zones: ZoneShare[];
}

/** Planned duration and time per zone of a workout, for one zone system. */
@Injectable({ providedIn: 'root' })
export class WorkoutStatsService {
  private durations = inject(DurationEstimationService);
  private zoneCls = inject(ZoneClassificationService);

  stats(training: Training, zoneSystem: ZoneSystem | null): WorkoutVizStats {
    const blocks = flattenElements(withRamps(training.blocks));
    const secondsOf = (b: WorkoutBlock) => this.durations.estimateDuration(b, training, zoneSystem);
    const total =
      training.estimatedDurationSeconds || blocks.reduce((acc, b) => acc + secondsOf(b), 0);
    const sport = normalizeSport(training.sportType);
    const parts = blocks
      .filter((b) => b.type !== 'PAUSE' && b.type !== 'TRANSITION')
      .map((b) => {
        const percent = blockColorIntensity(b) ?? 0;
        return { zone: this.zoneOf(b, percent, sport, zoneSystem), percent, seconds: secondsOf(b) };
      })
      .filter((p) => p.seconds > 0);
    return { totalDuration: formatTotalSeconds(total), zones: zoneShares(parts, sport) };
  }

  private zoneOf(
    block: WorkoutBlock,
    percent: number,
    sport: ReturnType<typeof normalizeSport>,
    zoneSystem: ZoneSystem | null,
  ): string {
    if (block.zoneTarget) return block.zoneTarget.toUpperCase();
    const defaults = this.zoneCls.defaultZonesBySport[sport];
    const own = zoneSystem?.zones[this.zoneCls.classifyZone(percent, zoneSystem.zones)];
    const zone = own ?? defaults[this.zoneCls.classifyZone(percent, defaults)];
    return zone?.label.toUpperCase() ?? 'Z1';
  }
}
