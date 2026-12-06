import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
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

  /** Same ordering rules as the backend: resting < threshold ≤ max. */
  readonly invalid = computed(() => {
    const max = this.maxHr();
    const lthr = this.lthr();
    const rest = this.restingHr();
    return (
      (!!max && !!lthr && lthr > max) ||
      (!!rest && !!lthr && rest >= lthr) ||
      (!!rest && !!max && rest >= max)
    );
  });

  emit(key: HeartRateKey, value: number | null): void {
    this.valueChange.emit({ key, value });
  }
}
