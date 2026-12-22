import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RovingRadiosDirective } from '../../roving-radios/roving-radios.directive';
import { TrainingActionTab } from '../training-action-form';

/** Where the workout comes from: the library (first, the common case) or the AI. */
@Component({
  selector: 'app-training-action-tabs',
  standalone: true,
  imports: [RovingRadiosDirective, TranslatePipe],
  template: `
    <div class="ui-seg tabs" role="radiogroup" appRovingRadios [attr.aria-label]="label()">
      @for (t of tabs; track t.id) {
        <button
          type="button"
          class="ui-seg__btn"
          role="radio"
          [attr.data-testid]="'tab-' + t.id"
          [attr.aria-checked]="tab() === t.id"
          [class.active]="tab() === t.id"
          [disabled]="disabled()"
          (click)="tabChange.emit(t.id)"
        >
          {{ t.label | translate }}
        </button>
      }
    </div>
  `,
  styles: `
    /* Spans the dialog width. */
    :host {
      display: block;
      width: 100%;
    }
    .tabs {
      display: flex;
      width: 100%;
    }
    .tabs .ui-seg__btn {
      flex: 1 1 0;
      min-height: 36px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrainingActionTabsComponent {
  readonly tab = input.required<TrainingActionTab>();
  /** Names the choice for screen readers. */
  readonly label = input.required<string>();
  readonly disabled = input(false);
  readonly tabChange = output<TrainingActionTab>();

  readonly tabs = [
    { id: 'select', label: 'TRAINING_ACTION.TAB_SELECT_EXISTING' },
    { id: 'ai', label: 'TRAINING_ACTION.TAB_CREATE_WITH_AI' },
  ] as const;
}
