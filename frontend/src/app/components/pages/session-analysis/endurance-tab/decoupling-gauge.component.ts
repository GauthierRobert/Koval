import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecouplingLevel } from '../analysis/decoupling';

/** Scale shown, in % of decoupling; values beyond it pin to the edge. */
const MIN = -5;
const MAX = 20;
const ZONES: { level: DecouplingLevel; from: number; to: number }[] = [
  { level: 'good', from: MIN, to: 5 },
  { level: 'moderate', from: 5, to: 10 },
  { level: 'high', from: 10, to: MAX },
];
const TICKS = [0, 5, 10, 15];

/**
 * Where the decoupling falls on the usual bands: under 5 % well coupled, 5–10 % some drift,
 * over 10 % strong drift. The band the session is in is drawn solid, the others faint.
 */
@Component({
  selector: 'app-decoupling-gauge',
  standalone: true,
  template: `
    <div class="track" aria-hidden="true">
      @for (z of zones; track z.level) {
        <span
          class="zone"
          [attr.data-level]="z.level"
          [class.active]="z.level === level()"
          [style.left.%]="pos(z.from)"
          [style.width]="'calc(' + (pos(z.to) - pos(z.from)) + '% - 2px)'"
        ></span>
      }
      <span class="marker" [style.left.%]="markerPct()"></span>
    </div>
    <div class="ticks" aria-hidden="true">
      @for (t of ticks; track t) {
        <span [style.left.%]="pos(t)">{{ t }}%</span>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      padding-top: 6px;
    }
    .track {
      position: relative;
      height: 8px;
    }
    /* Zones sit at their exact positions, a 2px gap after each, so the marker lines up with them. */
    .zone {
      --tone: var(--success-color);
      position: absolute;
      top: 0;
      bottom: 0;
      border-radius: 2px;
      background: color-mix(in srgb, var(--tone) 22%, transparent);
    }
    .zone:first-child {
      border-radius: 4px 2px 2px 4px;
    }
    .zone[data-level='moderate'] {
      --tone: oklch(0.8 0.14 85);
    }
    .zone[data-level='high'] {
      --tone: var(--danger-color);
      border-radius: 2px 4px 4px 2px;
    }
    .zone.active {
      background: color-mix(in srgb, var(--tone) 75%, transparent);
    }
    .marker {
      position: absolute;
      top: -5px;
      width: 4px;
      height: 18px;
      margin-left: -2px;
      border-radius: 2px;
      background: var(--text-color);
      box-shadow: 0 0 0 2px var(--surface-color);
      transition: left 200ms ease-out;
    }
    .ticks {
      position: relative;
      height: 16px;
      margin-top: 6px;
    }
    .ticks span {
      position: absolute;
      transform: translateX(-50%);
      font-size: var(--text-xs);
      color: var(--text-dim);
      font-variant-numeric: tabular-nums;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DecouplingGaugeComponent {
  readonly pct = input.required<number>();
  readonly level = input.required<DecouplingLevel>();

  readonly zones = ZONES;
  readonly ticks = TICKS;
  readonly markerPct = computed(() => this.pos(Math.max(MIN, Math.min(MAX, this.pct()))));

  pos(v: number): number {
    return ((v - MIN) / (MAX - MIN)) * 100;
  }
}
