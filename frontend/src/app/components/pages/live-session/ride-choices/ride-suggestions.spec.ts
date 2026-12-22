import { Training } from '../../../../models/training.model';
import { ScheduledWorkout } from '../../../../services/coach.service';
import { libraryRides, nextPlannedRide } from './ride-suggestions';

const TODAY = new Date('2026-12-23T10:00:00');
const planned = (over: Partial<ScheduledWorkout>) =>
  ({
    id: 'w',
    trainingId: 't',
    scheduledDate: '2026-12-23',
    status: 'PENDING',
    sportType: 'CYCLING',
    ...over,
  }) as ScheduledWorkout;
const training = (id: string, over: Partial<Training> = {}) =>
  ({ id, title: id, description: '', sportType: 'CYCLING', ...over }) as Training;

describe('nextPlannedRide', () => {
  it('offers today before a later ride', () => {
    const later = planned({ id: 'later', scheduledDate: '2026-12-25' });
    expect(nextPlannedRide([later, planned({ id: 'today' })], TODAY)?.id).toBe('today');
  });

  it('skips other sports and rides that are done, skipped or in the past', () => {
    const list = [
      planned({ id: 'run', sportType: 'RUNNING' }),
      planned({ id: 'done', status: 'COMPLETED' }),
      planned({ id: 'skipped', status: 'SKIPPED' }),
      planned({ id: 'past', scheduledDate: '2026-12-22' }),
    ];
    expect(nextPlannedRide(list, TODAY)).toBeNull();
  });
});

describe('libraryRides', () => {
  it('puts favourites first and leaves out the planned one and other sports', () => {
    const list = [
      training('a'),
      training('b', { favorite: true }),
      training('planned'),
      training('run', { sportType: 'RUNNING' }),
    ];
    expect(libraryRides(list, 'planned').map((t) => t.id)).toEqual(['b', 'a']);
  });
});
