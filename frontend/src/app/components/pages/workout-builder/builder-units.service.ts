import { inject, Injectable } from '@angular/core';
import { zoneTargetPercent } from '../../../services/default-zones';
import { combineLatest, map, Observable, shareReplay } from 'rxjs';
import { Training, WorkoutBlock } from '../../../models/training.model';
import { SPORT_META } from '../../../models/sport.registry';
import { AuthService, User } from '../../../services/auth.service';
import { DurationEstimationService } from '../../../services/duration-estimation.service';
import {
  blockColor,
  intensityToColor,
  ZoneClassificationService,
} from '../../../services/zone-classification.service';
import { legSportAt } from '../../shared/workout-sheet/brick-legs.utils';
import { LegSport } from '../../shared/workout-sheet/workout-sheet.model';
import { BuilderStateService } from './builder-state.service';
import { formatClock, SecondsOf } from './model/builder-metrics';
import { BuilderSport } from './model/builder-presets';

export interface ZoneOption {
  label: string;
  /** Translation key of the zone's name ('Threshold'). */
  nameKey: string;
  low: number;
  high: number;
  color: string;
  /** Intensity set when the zone is picked. */
  pick: number;
}

/** How intensities read for the athlete in the current sport: watts, pace, zones and colours. */
export interface BuilderUnits {
  sport: BuilderSport;
  /** Sport a top-level block is done in (bricks change sport at each transition). */
  legAt(index: number): LegSport | null;
  /** "212 W", "4:30 /km", "1:45 /100m", or '' when the athlete has no threshold for it. */
  targetText(pct: number, leg: LegSport | null): string;
  zones(leg: LegSport | null): ZoneOption[];
  zoneOf(pct: number, leg: LegSport | null): ZoneOption | null;
  color(block: WorkoutBlock, leg: LegSport | null): string;
  colorOf(pct: number, leg: LegSport | null): string;
  secondsOf: SecondsOf;
  /** True when the athlete set a threshold for this leg (so % can be shown in watts/pace). */
  hasThreshold(leg: LegSport | null): boolean;
}

/** Page-scoped: combines the athlete's thresholds with the workout's sport and blocks. */
@Injectable()
export class BuilderUnitsService {
  private auth = inject(AuthService);
  private state = inject(BuilderStateService);
  private zones = inject(ZoneClassificationService);
  private duration = inject(DurationEstimationService);

  readonly units$: Observable<BuilderUnits> = combineLatest([
    this.auth.user$,
    this.state.meta$.pipe(map((m) => m.sportType)),
    this.state.blocks$,
  ]).pipe(
    map(([user, sport, blocks]) => this.build(user, sport, blocks)),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  private build(user: User | null, sport: BuilderSport, blocks: WorkoutBlock[]): BuilderUnits {
    const legAt = (index: number): LegSport | null =>
      sport === 'BRICK' ? legSportAt(blocks, index) : sport;
    const threshold = (leg: LegSport | null) =>
      leg ? SPORT_META[leg].resolveThreshold(user) : null;
    const zoneCache = new Map<LegSport, ZoneOption[]>();
    const zonesFor = (leg: LegSport | null): ZoneOption[] => {
      const key = leg ?? 'CYCLING';
      if (!zoneCache.has(key)) {
        const defs = this.zones.defaultZonesBySport[key];
        zoneCache.set(
          key,
          defs.map((z, i) => ({
            label: z.label,
            nameKey: `THRESHOLDS.ZONE_${key}_${i + 1}`,
            low: z.low,
            high: z.high,
            color: this.zones.getZoneColor(i, defs, key),
            pick: zoneTargetPercent(z),
          })),
        );
      }
      return zoneCache.get(key)!;
    };
    const training = { sportType: sport === 'BRICK' ? 'CYCLING' : sport } as Training;
    return {
      sport,
      legAt,
      targetText: (pct, leg) => {
        const ref = threshold(leg);
        if (!ref || !leg || pct <= 0) return '';
        if (leg === 'CYCLING') return `${Math.round((ref * pct) / 100)} W`;
        const pace = formatClock(ref / (pct / 100));
        return leg === 'RUNNING' ? `${pace} /km` : `${pace} /100m`;
      },
      zones: zonesFor,
      zoneOf: (pct, leg) => {
        const list = zonesFor(leg);
        const defs = list.map((z) => ({ label: z.label, low: z.low, high: z.high }));
        return list[this.zones.classifyZone(pct, defs)] ?? null;
      },
      color: (block, leg) => blockColor(block, leg ?? 'CYCLING'),
      colorOf: (pct, leg) => intensityToColor(pct, leg ?? 'CYCLING'),
      secondsOf: (leaf) => this.duration.estimateDuration(leaf, training, null),
      hasThreshold: (leg) => !!threshold(leg),
    };
  }
}
