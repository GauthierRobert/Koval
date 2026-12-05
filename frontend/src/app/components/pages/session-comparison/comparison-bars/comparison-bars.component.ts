import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { BarItem } from '../comparison.utils';

/**
 * One value per compared session as a horizontal bar: letter badge, bar sharing the row's scale,
 * value and the difference with the reference session. Used by every comparison card.
 */
@Component({
  selector: 'app-comparison-bars',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <ul class="bars">
      @for (item of items; track item.letter) {
        <li class="bar-row" [class.is-missing]="item.display === null">
          <span class="sr-only">{{
            'SESSION_COMPARE.SESSION_LETTER' | translate: { letter: item.letter }
          }}</span>
          <span class="letter" [style.--series]="item.color" aria-hidden="true">{{
            item.letter
          }}</span>
          <span class="track">
            <span class="fill" [style.width.%]="item.pct" [style.--series]="item.color"></span>
          </span>
          <span class="value">
            @if (item.display !== null) {
              <strong>{{ item.display }}</strong>
              @if (unit) {
                <small>{{ unit }}</small>
              }
            } @else {
              <span class="no-data">{{ 'SESSION_COMPARE.NO_DATA' | translate }}</span>
            }
          </span>
          <span class="delta" [attr.data-tone]="item.delta?.tone ?? 'none'">
            @if (item.isReference) {
              <span class="ref-tag">{{ 'SESSION_COMPARE.REFERENCE_SHORT' | translate }}</span>
            } @else if (item.delta) {
              @if (item.delta.tone === 'same') {
                {{ 'SESSION_COMPARE.DELTA_SAME' | translate }}
              } @else {
                {{ item.delta.text }}
              }
            }
          </span>
          @if (item.meta) {
            <span class="meta">{{ item.meta }}</span>
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './comparison-bars.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonBarsComponent {
  @Input({ required: true }) items: BarItem[] = [];
  @Input() unit = '';
}
