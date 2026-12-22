import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

let nextId = 0;

/** "How hard did it feel?": ten steps from easy to max, and the word for the one picked. */
@Component({
  selector: 'app-rpe-scale',
  standalone: true,
  imports: [TranslatePipe],
  template: `
    <div role="group" [attr.aria-labelledby]="labelId" class="rpe">
      <div class="rpe-head">
        <span [id]="labelId" class="rpe-question">{{
          'ANALYSIS.HERO.RPE_QUESTION' | translate
        }}</span>
        @if (value(); as v) {
          <span class="rpe-current">{{ 'ANALYSIS.HERO.RPE_' + v | translate }}</span>
        }
      </div>
      <div class="rpe-scale">
        @for (n of steps; track n) {
          <button
            type="button"
            data-testid="rpe-tick"
            class="rpe-tick"
            [class.filled]="n <= (value() ?? 0)"
            [class.current]="value() === n"
            [attr.aria-pressed]="value() === n"
            [attr.aria-label]="'RPE ' + n"
            (click)="valueChange.emit(n)"
          >
            {{ n }}
          </button>
        }
      </div>
      <div class="rpe-ends" aria-hidden="true">
        <span>{{ 'ANALYSIS.HERO.RPE_EASY' | translate }}</span>
        <span>{{ 'ANALYSIS.HERO.RPE_MAX' | translate }}</span>
      </div>
    </div>
  `,
  styleUrl: './rpe-scale.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RpeScaleComponent {
  readonly value = input<number | null>(null);
  readonly valueChange = output<number>();

  readonly steps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  readonly labelId = `rpe-label-${nextId++}`;
}
