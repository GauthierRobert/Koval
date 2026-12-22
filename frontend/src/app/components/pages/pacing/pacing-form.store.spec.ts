import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SavedPacingPlan } from '../../../services/pacing-plans.service';
import { Race } from '../../../services/race.service';
import { GpxCourse } from './gpx-course.util';
import { PacingFormStore } from './pacing-form.store';

const course = (name: string) => ({ name }) as GpxCourse;

describe('PacingFormStore', () => {
  let form: PacingFormStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [PacingFormStore] });
    form = TestBed.inject(PacingFormStore);
  });

  it('names only the courses the sport uses, and keeps the other file', () => {
    form.setCourse('bike', course('bike.gpx'));
    form.setCourse('run', course('run.gpx'));
    expect(form.courseNames()).toEqual(['bike.gpx', 'run.gpx']);
    form.discipline.set('RUN');
    expect(form.courseNames()).toEqual(['run.gpx']);
    form.discipline.set('TRIATHLON');
    expect(form.courseNames()).toEqual(['bike.gpx', 'run.gpx']);
  });

  it('takes the targets of an opened plan instead of the ones typed before', () => {
    form.targetPowerPct.set(90);
    form.targetPacePct.set(105);
    form.applySaved({
      discipline: 'BIKE',
      bikeLoops: 2,
      runLoops: 1,
      athleteProfile: { ftp: 250, targetPowerWatts: 200 },
    } as SavedPacingPlan);
    expect(form.targetPowerPct()).toBe(80);
    expect(form.targetPacePct()).toBeNull();
    expect(form.bikeLoops()).toBe(2);
  });

  it('goes back to the inputs of the plan on screen', () => {
    form.setCourse('bike', course('bike.gpx'));
    const before = form.inputs();
    form.setCourse('bike', course('other.gpx'));
    form.patchProfile({ ftp: 300 });
    form.targetPowerPct.set(70);
    form.restore(before);
    expect(form.inputs()).toEqual(before);
  });

  it('follows the sport and swim distance of the linked race', () => {
    form.applyRace({ sport: 'SWIMMING', swimDistanceM: 3800 } as Race);
    expect(form.discipline()).toBe('SWIM');
    expect(form.profile().swimDistanceM).toBe(3800);
    form.applyRace({ sport: 'OTHER' } as Race);
    expect(form.discipline()).toBe('SWIM');
  });
});
