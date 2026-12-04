import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatPace } from '../../../shared/format/format.utils';
import { parsePace } from '../threshold-draft';

const FULL_PACE = /^\d{1,2}[:.']\d{2}$/;

/**
 * One reference value: a number (watts, kg) or a pace typed as "4:05". Numbers are emitted as
 * they are typed; a pace as soon as it is complete, and again when the field is left.
 */
@Component({
  selector: 'app-threshold-field',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './threshold-field.component.html',
  styleUrl: './threshold-field.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThresholdFieldComponent {
  readonly fieldId = input.required<string>();
  readonly labelKey = input.required<string>();
  readonly hintKey = input<string | null>(null);
  readonly unit = input('');
  readonly kind = input<'number' | 'pace'>('number');
  readonly value = input<number | null>(null);
  readonly min = input<number | null>(null);
  readonly max = input<number | null>(null);
  readonly compact = input(false);
  readonly valueChange = output<number | null>();

  readonly text = linkedSignal(() => {
    const v = this.value();
    if (v == null) return '';
    return this.kind() === 'pace' ? formatPace(v) : String(v);
  });
  readonly invalid = signal(false);
  readonly hintId = computed(() => `${this.fieldId()}-hint`);

  onInput(raw: string): void {
    if (this.kind() === 'number') {
      const n = raw.trim() === '' ? null : Number(raw);
      if (n === null || Number.isFinite(n)) this.valueChange.emit(n);
      return;
    }
    this.invalid.set(false);
    if (raw.trim() === '' || FULL_PACE.test(raw.trim())) this.commitPace(raw);
  }

  onBlur(raw: string): void {
    if (this.kind() === 'pace') this.commitPace(raw);
  }

  private commitPace(raw: string): void {
    const seconds = parsePace(raw);
    if (seconds === undefined) {
      this.invalid.set(true);
      return;
    }
    this.invalid.set(false);
    if (seconds !== this.value()) this.valueChange.emit(seconds);
  }
}
