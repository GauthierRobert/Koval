import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { DurationEstimationService } from './duration-estimation.service';
import { AuthService } from './auth.service';
import { Training, WorkoutBlock } from '../models/training.model';
import { ZoneSystem } from './zone';
import { User } from '../models/user.model';

const block = (extra: Partial<WorkoutBlock>): WorkoutBlock =>
  ({ type: 'STEADY', label: 'b', ...extra }) as WorkoutBlock;
const training = (sportType: Training['sportType']) =>
  ({ id: 't', title: 't', description: '', sportType }) as Training;

describe('DurationEstimationService', () => {
  let service: DurationEstimationService;
  const auth: { currentUser: User | null } = { currentUser: null };

  beforeEach(() => {
    auth.currentUser = { id: 'u1' } as User;
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: auth }],
    });
    service = TestBed.inject(DurationEstimationService);
  });

  it('returns an explicit duration / distance untouched', () => {
    const b = block({ durationSeconds: 600, distanceMeters: 5000 });
    expect(service.estimateDuration(b, training('RUNNING'), null)).toBe(600);
    expect(service.estimateDistance(b, training('RUNNING'), null)).toBe(5000);
  });

  it('returns 0 when nothing can be estimated', () => {
    expect(service.estimateDuration(block({}), training('CYCLING'), null)).toBe(0);
    auth.currentUser = null;
    expect(
      service.estimateDuration(block({ distanceMeters: 1000 }), training('RUNNING'), null),
    ).toBe(0);
    expect(
      service.estimateDistance(block({ durationSeconds: 60 }), training('RUNNING'), null),
    ).toBe(0);
  });

  it('returns 0 for sports without a speed model (BRICK)', () => {
    const b = block({ distanceMeters: 1000, intensityTarget: 100 });
    expect(service.estimateDuration(b, training('BRICK'), null)).toBe(0);
  });

  it('cycling: 30 km/h at 100% and speed scaling with sqrt(intensity)', () => {
    const at100 = block({ distanceMeters: 8330, intensityTarget: 100 });
    expect(service.estimateDuration(at100, training('CYCLING'), null)).toBe(1000);
    const at25 = block({ distanceMeters: 4165, intensityTarget: 25 });
    expect(service.estimateDuration(at25, training('CYCLING'), null)).toBe(1000);
  });

  it('running: uses threshold pace (default 4:00/km) and intensity as % of speed', () => {
    const b = block({ distanceMeters: 1000, intensityTarget: 100 });
    expect(service.estimateDuration(b, training('RUNNING'), null)).toBe(240);

    auth.currentUser = { id: 'u1', functionalThresholdPace: 300 } as User;
    expect(service.estimateDuration(b, training('RUNNING'), null)).toBe(300);
    expect(
      service.estimateDistance(
        block({ durationSeconds: 300, intensityTarget: 50 }),
        training('RUNNING'),
        null,
      ),
    ).toBe(500);
  });

  it('running: uses the zone system reference pace and resolves zone targets', () => {
    auth.currentUser = { id: 'u1', pace5k: 200 } as User;
    const zs = {
      name: '5k',
      coachId: 'c',
      sportType: 'RUNNING',
      referenceType: 'PACE_5K',
      zones: [{ label: 'Z2', low: 40, high: 60 }],
    } as ZoneSystem;

    const direct = block({ distanceMeters: 1000, intensityTarget: 100 });
    expect(service.estimateDuration(direct, training('RUNNING'), zs)).toBe(200);

    // zoneTarget matched case-insensitively -> mean 50% -> half speed -> double time.
    const byZone = block({ distanceMeters: 1000, zoneTarget: 'z2' });
    expect(service.estimateDuration(byZone, training('RUNNING'), zs)).toBe(400);
  });

  it('falls back to 50% intensity when no target or zone resolves', () => {
    const b = block({ distanceMeters: 500, zoneTarget: 'Z9' });
    // 50% of 1000/240 m/s -> 500 m in 240 s
    expect(service.estimateDuration(b, training('RUNNING'), null)).toBe(240);
  });

  it('swimming: uses CSS (default 1:30/100m)', () => {
    const b = block({ distanceMeters: 100, intensityTarget: 100 });
    expect(service.estimateDuration(b, training('SWIMMING'), null)).toBe(90);
    auth.currentUser = { id: 'u1', criticalSwimSpeed: 100 } as User;
    expect(service.estimateDuration(b, training('SWIMMING'), null)).toBe(100);
  });
});
