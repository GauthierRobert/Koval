import { ChangeDetectionStrategy, Component, input, linkedSignal, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ThresholdProblems } from '../threshold-problems';
import { ThresholdFieldComponent } from '../threshold-field/threshold-field.component';

export type HeartRateKey = 'maxHr' | 'lthr' | 'restingHr';

/**
 * Heart-rate references (max, threshold, resting), shared by every sport: they anchor heart-rate
 * zones and give heart-rate-only sessions a training load (hrTSS, else TRIMP).
 */
@Component({
  selector: 'app-heart-rate-fields',
  standalone: true,
  imports: [TranslatePipe, ThresholdFieldComponent],
  templateUrl: './heart-rate-fields.component.html',
  styleUrl: './heart-rate-fields.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeartRateFieldsComponent {
  readonly maxHr = input<number | null>(null);
  readonly lthr = input<number | null>(null);
  readonly restingHr = input<number | null>(null);
  readonly valueChange = output<{ key: HeartRateKey; value: number | null }>();

  readonly problems = input<ThresholdProblems>({});
  readonly reveal = input(false);

  /** Open once there is something to show; clearing the values does not fold it back. */
  readonly opened = linkedSignal<boolean, boolean>({
    source: () => !!this.lthr() || !!this.maxHr(),
    computation: (filled, previous) => filled || (previous?.value ?? false),
  });

  emit(key: HeartRateKey, value: number | null): void {
    this.valueChange.emit({ key, value });
  }
}
