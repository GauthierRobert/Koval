import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ThresholdSpec } from '../onboarding.model';

/**
 * The big value field of a threshold step: watts in one box, a pace in two numeric boxes
 * (minutes : seconds) so phones show the digit keypad. Emits seconds for a pace, `null` when empty.
 */
@Component({
  selector: 'app-threshold-input',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './threshold-input.component.html',
  styleUrl: './threshold-input.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThresholdInputComponent {
  readonly spec = input.required<ThresholdSpec>();
  readonly value = input<number | null>(null);
  readonly invalid = input(false);
  readonly describedBy = input<string | null>(null);
  readonly valueChange = output<number | null>();

  readonly minutes = signal('');
  readonly seconds = signal('');
  /** What this field last emitted, so a value coming back from the parent does not retype it. */
  private lastEmitted: number | null | undefined = undefined;

  constructor() {
    // A value set from outside (prefill, estimate, preset) rewrites the pace boxes.
    effect(() => {
      const v = this.value();
      if (v === this.lastEmitted) return;
      this.minutes.set(v == null ? '' : String(Math.floor(v / 60)));
      this.seconds.set(v == null ? '' : String(Math.round(v % 60)).padStart(2, '0'));
    });
  }

  onPower(raw: string): void {
    const n = raw.trim() === '' ? null : Math.round(Number(raw));
    this.emit(n != null && Number.isFinite(n) ? n : null);
  }

  onPace(part: 'min' | 'sec', raw: string): void {
    const digits = raw.replace(/\D/g, '').slice(0, 2);
    (part === 'min' ? this.minutes : this.seconds).set(digits);
    const m = this.minutes();
    const s = this.seconds();
    if (m === '' && s === '') {
      this.emit(null);
      return;
    }
    const sec = Number(s || 0);
    // Seconds above 59 emit -1, which no range accepts, so the step shows the error.
    this.emit(sec > 59 ? -1 : Number(m || 0) * 60 + sec);
  }

  private emit(value: number | null): void {
    this.lastEmitted = value;
    this.valueChange.emit(value);
  }

  /** Moves on to the seconds box once two minute digits are typed. */
  autoAdvance(raw: string, next: HTMLInputElement): void {
    if (raw.replace(/\D/g, '').length >= 2) next.focus();
  }
}
