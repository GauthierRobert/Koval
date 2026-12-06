import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { compassPoint, normalizeDeg } from '../../../utils/wind.util';

/**
 * Small arrow showing where a wind blows: `fromDeg` is the meteorological direction (where the wind
 * comes FROM, 0 = north), so the arrow points the other way, like on a weather map.
 */
@Component({
  selector: 'app-wind-arrow',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <svg
      class="wind-arrow"
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      role="img"
      [attr.aria-label]="
        'COMMON.WIND_FROM' | translate: { from: ('COMMON.COMPASS_' + point() | translate) }
      "
    >
      <g [attr.transform]="'rotate(' + rotation() + ' 12 12)'">
        <path
          d="M12 3v15M6.5 13 12 19l5.5-6"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </g>
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      line-height: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WindArrowComponent {
  /** Direction the wind blows FROM, degrees clockwise from north. */
  readonly fromDeg = input.required<number>();
  readonly size = input(14);

  /** The drawn arrow points down (blowing south, i.e. a northerly): rotate by the "from" angle. */
  readonly rotation = computed(() => normalizeDeg(this.fromDeg()));
  readonly point = computed(() => compassPoint(this.fromDeg()));
}
