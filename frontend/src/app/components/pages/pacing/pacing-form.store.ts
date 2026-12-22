import { computed, Injectable, signal } from '@angular/core';
import { AthleteProfile, PacingContext } from '../../../services/pacing.service';
import { SavedPacingPlan } from '../../../services/pacing-plans.service';
import { Race } from '../../../services/race.service';
import { GpxCourse } from './gpx-course.util';
import {
  applyContextDefaults,
  disciplineFromRaceSport,
  needsBike,
  needsRun,
  percentOf,
  withTargets,
} from './pacing-page.helpers';
import { PacingInputs } from './pacing-inputs';

export type CourseLeg = 'bike' | 'run';

/** What the athlete fills in to get a pacing plan. Provided by the pacing page. */
@Injectable()
export class PacingFormStore {
  readonly discipline = signal('TRIATHLON');
  // Courses are kept per leg, so switching Bike → Triathlon keeps the bike file.
  readonly bikeCourse = signal<GpxCourse | null>(null);
  readonly runCourse = signal<GpxCourse | null>(null);
  readonly bikeLoops = signal(1);
  readonly runLoops = signal(1);
  // Fatigue resistance and wind are filled from the pacing context (FRI, race-day forecast).
  readonly profile = signal<AthleteProfile>({
    nutritionPreference: 'MIXED',
    bikeType: 'ROAD_AERO',
  });
  readonly targetPowerPct = signal<number | null>(null);
  readonly targetPacePct = signal<number | null>(null);

  readonly needsBike = computed(() => needsBike(this.discipline()));
  readonly needsRun = computed(() => needsRun(this.discipline()));

  readonly inputs = computed<PacingInputs>(() => ({
    discipline: this.discipline(),
    profile: this.profile(),
    bikeCourse: this.bikeCourse(),
    runCourse: this.runCourse(),
    bikeLoops: this.bikeLoops(),
    runLoops: this.runLoops(),
    targetPowerPct: this.targetPowerPct(),
    targetPacePct: this.targetPacePct(),
  }));

  /** Course file names in leg order, used for the results title. */
  readonly courseNames = computed(() =>
    [
      this.needsBike() ? this.bikeCourse()?.name : undefined,
      this.needsRun() ? this.runCourse()?.name : undefined,
    ].filter((name): name is string => !!name),
  );

  restore(inputs: PacingInputs): void {
    this.discipline.set(inputs.discipline);
    this.profile.set(inputs.profile);
    this.bikeCourse.set(inputs.bikeCourse);
    this.runCourse.set(inputs.runCourse);
    this.bikeLoops.set(inputs.bikeLoops);
    this.runLoops.set(inputs.runLoops);
    this.targetPowerPct.set(inputs.targetPowerPct);
    this.targetPacePct.set(inputs.targetPacePct);
  }

  patchProfile(patch: Partial<AthleteProfile>): void {
    this.profile.update((profile) => ({ ...profile, ...patch }));
  }

  setBikeType(value: string): void {
    this.patchProfile({ bikeType: value as AthleteProfile['bikeType'] });
  }

  setCourse(leg: CourseLeg, course: GpxCourse): void {
    (leg === 'bike' ? this.bikeCourse : this.runCourse).set(course);
  }

  /** Fatigue resistance from the FRI and race-day wind, only into fields left empty. */
  applyContext(context: PacingContext): void {
    this.profile.update((profile) => applyContextDefaults(profile, context));
  }

  /** The sport and the swim distance of the race the plan is for. */
  applyRace(race: Race): void {
    this.discipline.set(disciplineFromRaceSport(race.sport) ?? this.discipline());
    if (race.swimDistanceM) this.patchProfile({ swimDistanceM: race.swimDistanceM });
  }

  /** The inputs a saved plan was made from, with its targets and not the ones typed before. */
  applySaved(saved: SavedPacingPlan): void {
    this.discipline.set(saved.discipline);
    this.patchProfile(saved.athleteProfile ?? {});
    this.bikeLoops.set(saved.bikeLoops);
    this.runLoops.set(saved.runLoops);
    const { ftp, thresholdPaceSec, targetPowerWatts, targetPaceSecPerKm } =
      saved.athleteProfile ?? {};
    this.targetPowerPct.set(percentOf(targetPowerWatts, ftp));
    this.targetPacePct.set(percentOf(targetPaceSecPerKm, thresholdPaceSec));
  }

  /** Turns the targets in % into the absolute values the engine works with. */
  resolveTargets(): void {
    this.profile.set(withTargets(this.profile(), this.targetPowerPct(), this.targetPacePct()));
  }
}
