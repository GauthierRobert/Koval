import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MetricRow, SessionIdentity } from '../comparison.utils';

/** One line per metric, one column per session: value, and the difference with the reference. */
@Component({
  selector: 'app-comparison-table',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <table class="table">
      <thead>
        <tr>
          <td></td>
          @for (s of sessions(); track s.letter) {
            <th scope="col">
              <span class="letter" [style.--series]="s.color">{{ s.letter }}</span>
              @if ($first) {
                <span class="ref">{{ 'SESSION_COMPARE.REFERENCE_SHORT' | translate }}</span>
              }
            </th>
          }
        </tr>
      </thead>
      <tbody>
        @for (row of rows(); track row.key) {
          <tr>
            <th scope="row">
              {{ row.labelKey | translate }}
              @if (row.unit) {
                <span class="unit">{{ row.unit }}</span>
              }
            </th>
            @for (item of row.items; track item.letter) {
              <td>
                <span class="value">{{ item.display ?? '—' }}</span>
                @if (item.delta; as d) {
                  <span class="delta" [attr.data-tone]="d.tone">
                    @if (d.tone === 'same') {
                      {{ 'SESSION_COMPARE.DELTA_SAME' | translate }}
                    } @else {
                      {{ short(d.text, row.unit) }}
                    }
                  </span>
                }
              </td>
            }
          </tr>
        }
      </tbody>
    </table>
  `,
  styleUrl: './comparison-table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonTableComponent {
  readonly rows = input.required<MetricRow[]>();

  readonly sessions = computed<SessionIdentity[]>(() => this.rows()[0]?.items ?? []);

  /** The unit is in the row title: "+12 W" reads "+12" in the cell. */
  short(delta: string, unit: string): string {
    return unit && delta.endsWith(` ${unit}`) ? delta.slice(0, -unit.length - 1) : delta;
  }
}
