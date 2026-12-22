import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatPace } from '../../../shared/format/format.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { SportIconComponent } from '../../../shared/sport-icon/sport-icon.component';
import { isInRange, ThresholdSpec } from '../onboarding.model';
import { ThresholdEstimatorComponent } from '../threshold-estimator/threshold-estimator.component';
import { ThresholdInputComponent } from '../threshold-input/threshold-input.component';

/** One sport's threshold: the value, why it matters, and help for athletes who do not know it. */
@Component({
  selector: 'app-threshold-step',
  standalone: true,
  imports: [
    TranslatePipe,
    IconComponent,
    SportIconComponent,
    ThresholdInputComponent,
    ThresholdEstimatorComponent,
  ],
  templateUrl: './threshold-step.component.html',
  styleUrl: './threshold-step.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThresholdStepComponent {
  readonly spec = input.required<ThresholdSpec>();
  readonly value = input<number | null>(null);
  /** Coaches may leave a threshold empty; athletes may not. */
  readonly optional = input(false);
  /** Set once the athlete tried to continue, so an empty required field is flagged. */
  readonly showErrors = input(false);
  /** The value is an estimate, so the step says it can be refined later. */
  readonly estimated = input(false);
  readonly valueChange = output<number | null>();
  readonly estimate = output<number>();
  /** The athlete does not do this sport. */
  readonly notMySport = output<void>();

  /** The "I don't know" estimator, opened on demand and closed again on the next sport. */
  readonly helpOpen = linkedSignal({ source: () => this.spec().key, computation: () => false });

  readonly outOfRange = computed(
    () => this.value() != null && !isInRange(this.spec(), this.value()),
  );
  readonly missing = computed(() => this.showErrors() && !this.optional() && this.value() == null);
  readonly rangeLabel = computed(() => {
    const s = this.spec();
    const f = (v: number) => (s.kind === 'power' ? String(v) : formatPace(v));
    return `${f(s.min)}–${f(s.max)} ${s.unit}`;
  });

  onEstimate(value: number): void {
    this.estimate.emit(value);
    this.helpOpen.set(false);
  }
}
