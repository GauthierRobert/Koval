import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RovingRadiosDirective } from '../../pages/live-session/roving-radios.directive';
import { IconComponent } from '../icon/icon.component';
import { UiIconName } from '../icon/ui-icon.shapes';

export interface SegmentedOption<T = string> {
  value: T;
  /** Translation key, or plain text (rendered unchanged). */
  label: string;
  icon?: UiIconName;
  disabled?: boolean;
}

/**
 * Segmented control: one choice among 2–5 short ones, applied at once (period, view, unit).
 * A radio group for assistive tech and the keyboard (one Tab stop, arrow keys choose). On a
 * narrow screen the row scrolls sideways and the chosen segment is kept in view.
 *
 *   <app-segmented [options]="periods" [value]="period()" label="POWER.PERIOD"
 *                  (valueChange)="setPeriod($event)" />
 */
@Component({
  selector: 'app-segmented',
  standalone: true,
  imports: [TranslatePipe, RovingRadiosDirective, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ui-seg"
      [class.ui-seg--fill]="fill()"
      role="radiogroup"
      [attr.aria-label]="label() | translate"
      appRovingRadios
    >
      @for (option of options(); track option.value) {
        <button
          type="button"
          role="radio"
          class="ui-seg__btn"
          [attr.aria-checked]="option.value === value()"
          [disabled]="option.disabled ?? false"
          (click)="choose(option.value)"
        >
          @if (option.icon; as icon) {
            <svg [appIcon]="icon" width="16" height="16" aria-hidden="true"></svg>
          }
          {{ option.label | translate }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: inline-flex;
      min-width: 0;
      max-width: 100%;
    }
    :host(.is-fill) {
      display: flex;
      width: 100%;
    }
  `,
  host: { '[class.is-fill]': 'fill()' },
})
export class SegmentedComponent<T = string> {
  readonly options = input.required<readonly SegmentedOption<T>[]>();
  readonly value = input.required<T>();
  /** Names the group for screen readers (translation key or plain text). */
  readonly label = input.required<string>();
  /** Equal segments over the full width. */
  readonly fill = input(false);
  readonly valueChange = output<T>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  constructor() {
    afterRenderEffect(() => {
      this.value();
      this.options();
      this.revealChecked();
    });
  }

  choose(value: T): void {
    if (value !== this.value()) this.valueChange.emit(value);
  }

  /** Scrolls the track only, never the page. */
  private revealChecked(): void {
    const track = this.host.nativeElement.querySelector<HTMLElement>('.ui-seg');
    const checked = track?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!track || !checked || track.scrollWidth <= track.clientWidth) return;
    track.scrollLeft = checked.offsetLeft - (track.clientWidth - checked.offsetWidth) / 2;
  }
}
