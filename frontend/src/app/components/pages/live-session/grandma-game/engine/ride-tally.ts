import { MONUMENT_CLIMB_IDS, MonumentClimbId } from '../maps/world/monument-climbs';
import { REGIONS } from '../maps/world/world-regions';
import type { RegionId } from '../maps/world/world-types';
import type { AttackUpdate } from './grandma-attack';
import type { TallyCheckpoint } from './ride-checkpoint';

/**
 * What a ride counts as it goes, for its recap: grandma's attacks and the ones caught, the
 * climb records, the famous summits and the kilometres ridden in each region.
 */
export class RideTally {
  attacks = 0;
  attacksCaught = 0;
  climbRecords = 0;
  readonly summits: MonumentClimbId[] = [];
  readonly regionKm: Partial<Record<RegionId, number>> = {};

  /** One step of her attacks: one called off (nothing left to hold) never happened. */
  attack(update: AttackUpdate): void {
    if (update.started) this.attacks++;
    if (update.calledOff) this.attacks--;
    if (update.caught) this.attacksCaught++;
  }

  /** A timed climb was topped; `id`: the famous climb it is, if any. */
  summit(id: MonumentClimbId | undefined): void {
    if (id && !this.summits.includes(id)) this.summits.push(id);
  }

  ride(region: RegionId, metres: number): void {
    if (metres > 0) this.regionKm[region] = (this.regionKm[region] ?? 0) + metres / 1000;
  }

  /** `chased`: she is away on an attack, which a ride picked up later will not see the end of. */
  checkpoint(chased: boolean): TallyCheckpoint {
    return {
      attacks: this.attacks - (chased ? 1 : 0),
      attacksCaught: this.attacksCaught,
      climbRecords: this.climbRecords,
      summits: [...this.summits],
      regionKm: { ...this.regionKm },
    };
  }

  /** Counts on from a checkpoint; what is not of this world (any more) is left out. */
  resume(saved: TallyCheckpoint): void {
    this.attacks = Math.max(0, saved.attacks);
    this.attacksCaught = saved.attacksCaught;
    this.climbRecords = saved.climbRecords;
    for (const id of MONUMENT_CLIMB_IDS) if (saved.summits.includes(id)) this.summits.push(id);
    for (const [id, km] of Object.entries(saved.regionKm))
      if (id in REGIONS) this.regionKm[id as RegionId] = km;
  }
}
