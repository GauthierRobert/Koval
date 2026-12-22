import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { criticalPowerFromTest } from '../threshold-draft';
import { ThresholdProblems } from '../threshold-problems';
import { ThresholdFieldComponent } from '../threshold-field/threshold-field.component';

/**
 * The 3 + 12 minute test, folded away, with the critical power and W′ it gives. Zones follow the
 * FTP, not this value, so it can be taken over as FTP.
 */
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
  /** The FTP on the page, to offer the critical power only when it differs. */
  readonly ftp = input<number | null>(null);
  readonly problems = input<ThresholdProblems>({});
  readonly reveal = input(false);
  readonly useAsFtp = output<number>();

  readonly derived = computed(() =>
    this.problems().power3MinW || this.problems().power12MinW
      ? null
      : criticalPowerFromTest(this.power3Min(), this.power12Min()),
  );
}
