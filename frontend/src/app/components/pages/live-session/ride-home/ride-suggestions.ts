import { Training } from '../../../../models/training.model';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { displayStatus } from '../../../shared/workout-detail-modal/workout-detail.utils';

/** How many workouts of the library are offered besides the planned one. */
const LIBRARY_ROWS = 4;

/** The next ride to do from the schedule (today first), or null when none is planned. */
export function nextPlannedRide(
  schedule: ScheduledWorkout[],
  today = new Date(),
): ScheduledWorkout | null {
  return (
    schedule
      .filter(
        (w) => w.sportType === 'CYCLING' && !!w.trainingId && displayStatus(w, today) === 'PENDING',
      )
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))[0] ?? null
  );
}

/** A few cycling workouts of the library, favourites first, without the one already offered. */
export function libraryRides(trainings: Training[], exceptId: string | null): Training[] {
  return trainings
    .filter((t) => t.sportType === 'CYCLING' && t.id !== exceptId)
    .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite))
    .slice(0, LIBRARY_ROWS);
}
