import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { complianceTone } from '../coach-compliance-overview/compliance.utils';

const RADIUS = 15.9155; // circumference = 100, so the dash array is the percentage

/**
 * Small ring filled to a compliance percentage, coloured by tone (good / warn / bad;
 * grey when nothing is due). With `showValue` the percentage is written inside.
 * Purely visual: callers put the number in text or a label next to it.
 */
@Component({
  selector: 'app-compliance-ring',
  standalone: true,
  template: `
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <circle class="track" cx="18" cy="18" [attr.r]="r" />
      @if (percent() !== null) {
        <circle
          class="fill"
          cx="18"
          cy="18"
          [attr.r]="r"
          [attr.stroke-dasharray]="dash()"
          transform="rotate(-90 18 18)"
        />
      }
    </svg>
    @if (showValue()) {
      <span class="value">{{ percent() === null ? '–' : percent() }}</span>
    }
  `,
  styles: `
    :host {
      --ring-size: 22px;
      --ring-color: var(--text-dim);
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--ring-size);
      height: var(--ring-size);
      flex-shrink: 0;
    }
    :host([data-tone='good']) {
      --ring-color: var(--success-color);
    }
    :host([data-tone='warn']) {
      --ring-color: var(--accent-color);
    }
    :host([data-tone='bad']) {
      --ring-color: var(--danger-color);
    }
    :host([size='lg']) {
      --ring-size: 44px;
    }
    svg {
      width: 100%;
      height: 100%;
    }
    circle {
      fill: none;
      stroke-width: 4;
    }
    .track {
      stroke: var(--overlay-10);
    }
    .fill {
      stroke: var(--ring-color);
      stroke-linecap: round;
      transition: stroke-dasharray var(--transition-base);
    }
    .value {
      position: absolute;
      font-size: var(--text-sm);
      font-weight: var(--weight-bold);
      font-variant-numeric: tabular-nums;
      color: var(--text-color);
    }
  `,
  host: { '[attr.data-tone]': 'tone()', '[attr.size]': 'size()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComplianceRingComponent {
  readonly percent = input<number | null>(null);
  readonly size = input<'sm' | 'lg'>('sm');
  readonly showValue = input(false);

  readonly r = RADIUS;
  readonly tone = computed(() => complianceTone(this.percent()));
  /** Keeps a visible sliver at 0 % so "nothing done" reads differently from "nothing due". */
  readonly dash = computed(() => {
    const p = Math.max(2, Math.min(100, this.percent() ?? 0));
    return `${p} ${100 - p}`;
  });
}
