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
import { parseNumber, parsePace } from '../threshold-draft';
import { formatProblem, rangeProblem, ThresholdProblem } from '../threshold-problems';

const FULL_PACE = /^\d{1,2}[:.']\d{2}$/;

/**
 * One reference value: a number (watts, kg, bpm) or a pace typed as "4:05". Numbers are emitted as
 * they are typed (whole once the field is left); a pace as soon as it is complete, and again when
 * the field is left. What is wrong shows once the field was left, or when the page asks for it
 * (`reveal`).
 *
 * With `emitInvalid`, text that is no value goes out as `NaN`, for a page that must not save around
 * it and judges the values itself (`problem`). Without it the last good value simply stays, and
 * `min` / `max` are checked here.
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
  /** Where the value comes from, when that matters (translation key). */
  readonly noteKey = input<string | null>(null);
  readonly unit = input('');
  readonly kind = input<'number' | 'pace'>('number');
  readonly value = input<number | null>(null);
  readonly min = input<number | null>(null);
  readonly max = input<number | null>(null);
  readonly compact = input(false);
  readonly emitInvalid = input(false);
  readonly problem = input<ThresholdProblem | null | undefined>(null);
  /** The athlete tried to save: show the problem even if the field was never touched. */
  readonly reveal = input(false);
  readonly valueChange = output<number | null>();

  readonly text = linkedSignal<number | null, string>({
    source: () => this.value(),
    computation: (v, previous) => {
      if (v === null) return '';
      if (Number.isNaN(v)) return previous?.value ?? '';
      return this.kind() === 'pace' ? formatPace(v) : String(v);
    },
  });
  private readonly left = signal(false);
  /** The text in the box is no value, and was not emitted. */
  private readonly refused = signal(false);
  private readonly ownProblem = computed(() => {
    const pace = this.kind() === 'pace';
    const limits = { min: this.min() ?? 0, max: this.max() ?? Infinity, unit: this.unit() };
    return (
      formatProblem(this.refused() ? NaN : this.value(), pace) ??
      rangeProblem(this.value(), limits, pace)
    );
  });
  readonly shownProblem = computed(() =>
    this.left() || this.reveal() ? (this.problem() ?? this.ownProblem()) : null,
  );
  readonly describedBy = computed(() => {
    const id = this.fieldId();
    const parts = [
      this.shownProblem() && `${id}-problem`,
      this.noteKey() && `${id}-note`,
      this.hintKey() && !this.shownProblem() && `${id}-hint`,
    ].filter(Boolean);
    return parts.length ? parts.join(' ') : null;
  });

  onInput(raw: string): void {
    // Follow what is in the box, so putting the saved value back always rewrites it.
    this.text.set(raw);
    if (this.kind() === 'number') this.commit(parseNumber(raw));
    else if (raw.trim() === '' || FULL_PACE.test(raw.trim())) this.commit(parsePace(raw));
  }

  onBlur(raw: string): void {
    const value = this.kind() === 'pace' ? parsePace(raw) : parseNumber(raw);
    this.commit(typeof value === 'number' ? Math.round(value) : value);
    this.left.set(true);
  }

  private commit(value: number | null | undefined): void {
    this.refused.set(value === undefined && !this.emitInvalid());
    if (this.refused()) return;
    const next = value === undefined ? NaN : value;
    if (!Object.is(next, this.value())) this.valueChange.emit(next);
  }
}
