import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { criticalPowerFromTest } from '../threshold-draft';
import { ThresholdFieldComponent } from '../threshold-field/threshold-field.component';

/** The 3 + 12 minute test, folded away, with the critical power and W′ it gives. */
@Component({
  selector: 'app-cp-test',
  standalone: true,
  imports: [TranslatePipe, ThresholdFieldComponent],
  templateUrl: './cp-test.component.html',
  styleUrl: './cp-test.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CpTestComponent {
  readonly power3Min = input<number | null>(null);
  readonly power12Min = input<number | null>(null);
  readonly power3MinChange = output<number | null>();
  readonly power12MinChange = output<number | null>();

  readonly derived = computed(() => criticalPowerFromTest(this.power3Min(), this.power12Min()));
  readonly invalidOrder = computed(() => {
    const p3 = this.power3Min();
    const p12 = this.power12Min();
    return !!p3 && !!p12 && p3 <= p12;
  });
}
