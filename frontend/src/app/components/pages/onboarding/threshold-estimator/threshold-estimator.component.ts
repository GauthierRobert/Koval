import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatPace } from '../../../shared/format/format.utils';
import {
  cssFromTimeTrials,
  ftpFromTwentyMinutes,
  parseDuration,
  RACE_DISTANCES_KM,
  RaceDistance,
  thresholdPaceFromRace,
} from '../onboarding-estimates';
import { FITNESS_LEVELS, FitnessLevel, isInRange, ThresholdSpec } from '../onboarding.model';

/**
 * Helps an athlete who does not know a threshold: estimate it from a recent test or race, or
 * start from a typical value for their level. Emits the value to use; the athlete can retest later.
 */
@Component({
  selector: 'app-threshold-estimator',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './threshold-estimator.component.html',
  styleUrl: './threshold-estimator.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThresholdEstimatorComponent {
  readonly spec = input.required<ThresholdSpec>();
  readonly estimate = output<number>();

  readonly levels = FITNESS_LEVELS;
  readonly distances = Object.keys(RACE_DISTANCES_KM) as RaceDistance[];

  readonly power20 = signal<number | null>(null);
  readonly raceDistance = signal<RaceDistance>('10K');
  readonly raceTime = signal('');
  readonly time400 = signal('');
  readonly time200 = signal('');

  /** The value the test inputs give, or null while they are incomplete or implausible. */
  readonly result = computed<number | null>(() => {
    const spec = this.spec();
    let value: number | null;
    switch (spec.key) {
      case 'ftp':
        value = ftpFromTwentyMinutes(this.power20());
        break;
      case 'functionalThresholdPace':
        value = thresholdPaceFromRace(
          RACE_DISTANCES_KM[this.raceDistance()],
          parseDuration(this.raceTime()),
        );
        break;
      case 'criticalSwimSpeed':
        value = cssFromTimeTrials(parseDuration(this.time400()), parseDuration(this.time200()));
        break;
    }
    return isInRange(spec, value) ? value : null;
  });

  /** The last field was left: only then is an unusable result worth saying. */
  readonly left = signal(false);
  readonly unusable = computed(() => {
    if (!this.left() || this.result() !== null) return false;
    switch (this.spec().key) {
      case 'ftp':
        return this.power20() !== null;
      case 'functionalThresholdPace':
        return this.raceTime().trim() !== '';
      case 'criticalSwimSpeed':
        return this.time400().trim() !== '' && this.time200().trim() !== '';
    }
  });

  readonly resultLabel = computed(() => {
    const v = this.result();
    if (v == null) return '';
    return this.format(v);
  });

  format(value: number): string {
    const spec = this.spec();
    return spec.kind === 'power' ? `${value} ${spec.unit}` : `${formatPace(value)} ${spec.unit}`;
  }

  presetLabel(level: FitnessLevel): string {
    return this.format(this.spec().presets[level]);
  }

  usePreset(level: FitnessLevel): void {
    this.estimate.emit(this.spec().presets[level]);
  }

  useResult(): void {
    const v = this.result();
    if (v != null) this.estimate.emit(v);
  }

  setPower(raw: string): void {
    this.power20.set(raw.trim() === '' ? null : Number(raw));
  }
}
