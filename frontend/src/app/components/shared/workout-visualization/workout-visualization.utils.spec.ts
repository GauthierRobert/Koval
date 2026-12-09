import { describe, expect, it } from 'vitest';
import { Training, WorkoutBlock, flattenElements } from '../../../models/training.model';
import { User } from '../../../services/auth.service';
import { manualSendProviders, pauseBarIntensities } from './workout-visualization.utils';

describe('pauseBarIntensities', () => {
  it('draws rest inside a set at the mean work intensity of that set', () => {
    const blocks: WorkoutBlock[] = [
      { type: 'WARMUP', label: '', durationSeconds: 600, intensityTarget: 60 },
      {
        type: 'INTERVAL',
        label: '',
        repetitions: 2,
        elements: [
          { type: 'INTERVAL', label: '', durationSeconds: 120, intensityTarget: 110 },
          { type: 'INTERVAL', label: '', durationSeconds: 60, intensityTarget: 90 },
          { type: 'PAUSE', label: '', durationSeconds: 60 },
        ],
      },
    ];

    const result = pauseBarIntensities(blocks);

    expect(result).toHaveLength(flattenElements(blocks).length);
    expect(result).toEqual([null, null, null, 100, null, null, 100]);
  });

  it('counts the generated rest between reps as part of the set', () => {
    const blocks: WorkoutBlock[] = [
      {
        type: 'INTERVAL',
        label: '',
        repetitions: 2,
        restDurationSeconds: 240,
        restIntensity: 0,
        elements: [{ type: 'INTERVAL', label: '', durationSeconds: 480, intensityTarget: 100 }],
      },
    ];

    expect(pauseBarIntensities(blocks)).toEqual([null, 100, null]);
  });

  it('uses the nearest working neighbours for a pause outside any set', () => {
    const blocks: WorkoutBlock[] = [
      { type: 'STEADY', label: '', durationSeconds: 600, intensityTarget: 80 },
      { type: 'PAUSE', label: '', durationSeconds: 60 },
      { type: 'RAMP', label: '', durationSeconds: 600, intensityStart: 90, intensityEnd: 110 },
    ];

    expect(pauseBarIntensities(blocks)).toEqual([null, 90, null]);
  });

  it('returns null when there is no work to match', () => {
    expect(pauseBarIntensities([{ type: 'PAUSE', label: '', durationSeconds: 60 }])).toEqual([
      null,
    ]);
  });
});

describe('manualSendProviders', () => {
  const ride = { sportType: 'CYCLING' } as Training;
  const swim = { sportType: 'SWIMMING' } as Training;
  const user = {
    linkedAccounts: { garmin: true, wahoo: true, suunto: false, nolioWrite: true },
    garminAutoPushWorkouts: false,
    wahooAutoPushWorkouts: false,
    nolioAutoSyncWorkouts: true,
  } as User;

  it('lists linked apps whose auto-push is off', () => {
    expect(manualSendProviders(user, ride)).toEqual(['garmin', 'wahoo']);
  });

  it('leaves Wahoo out for a swim', () => {
    expect(manualSendProviders(user, swim)).toEqual(['garmin']);
  });

  it('is empty without a user', () => {
    expect(manualSendProviders(null, ride)).toEqual([]);
  });
});
