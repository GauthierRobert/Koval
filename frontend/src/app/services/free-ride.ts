import { Training } from '../models/training.model';

/** Id of the synthetic workout behind a free ride (never stored as a training). */
export const FREE_RIDE_ID = 'free-ride';

/**
 * A ride without a workout: one open-ended block with no target, so the trainer is never
 * driven in ERG (the rider uses the gears, or SIM mode follows the road) and the ride lasts
 * until the rider ends it. Saved like any session, under `title`.
 */
export function freeRideTraining(title: string): Training {
  return {
    id: FREE_RIDE_ID,
    title,
    description: '',
    sportType: 'CYCLING',
    blocks: [{ type: 'FREE', durationSeconds: 0, label: title }],
  };
}

export function isFreeRide(training: Training | null | undefined): boolean {
  return training?.id === FREE_RIDE_ID;
}
