import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { COMPARE_KEYS, ComparePeriod } from './compare-period';

/** "Am I stronger than before?": the earlier period drawn beside the current one. */
@Component({
  selector: 'app-compare-select',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="compare">
      <span>{{ 'POWER.COMPARE_LABEL' | translate }}</span>
      <select data-testid="compare-select" (change)="choose($any($event.target).value)">
        @for (mode of modes; track mode) {
          <option [value]="mode" [selected]="mode === value()">
            {{ keys[mode] | translate }}
          </option>
        }
      </select>
    </label>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .compare {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      min-width: 0;
      font-size: var(--text-sm);
      color: var(--text-muted);
    }
    .compare span {
      flex: none;
    }
    select {
      flex: 0 1 auto;
      min-width: 0;
      text-overflow: ellipsis;
    }
    /* "No comparison" says it all: the label would push the unit switch to its own row. */
    @media (max-width: 480px) {
      .compare span {
        position: absolute;
        overflow: hidden;
        width: 1px;
        height: 1px;
        clip-path: inset(50%);
      }
      select {
        width: 100%;
      }
    }
  `,
})
export class CompareSelectComponent {
  readonly value = input.required<ComparePeriod>();
  readonly valueChange = output<ComparePeriod>();

  readonly keys = COMPARE_KEYS;
  readonly modes: ComparePeriod[] = ['NONE', 'PREVIOUS', 'LAST_YEAR'];

  choose(mode: string): void {
    const match = this.modes.find((m) => m === mode);
    if (match) this.valueChange.emit(match);
  }
}
