import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ComparisonSessionEntry } from '../../../../services/session-comparison.service';
import { sessionIdentity } from '../comparison.utils';
import { buildBestEfforts } from '../comparison-blocks.utils';
import { ComparisonPowerCurveComponent } from '../comparison-power-curve/comparison-power-curve.component';

/** Power tab: overlaid mean-maximal curves and the best effort per key duration. */
@Component({
  selector: 'app-comparison-best-efforts',
  standalone: true,
  imports: [TranslatePipe, ComparisonPowerCurveComponent],
  templateUrl: './comparison-best-efforts.component.html',
  styleUrl: './comparison-best-efforts.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonBestEffortsComponent {
  readonly sessions = input.required<ComparisonSessionEntry[]>();

  readonly identities = computed(() =>
    this.sessions().map((s, i) => ({ id: s.id, title: s.title, ...sessionIdentity(i) })),
  );
  readonly colors = computed(() => this.identities().map((i) => i.color));

  readonly rows = computed(() =>
    buildBestEfforts(this.sessions()).map((row) => {
      const best = Math.max(...row.items.map((it) => it.pct));
      return {
        ...row,
        items: row.items.map((it) => ({ ...it, isBest: it.display !== null && it.pct === best })),
      };
    }),
  );
}
