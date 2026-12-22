import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DecouplingAnalysis, HILLY_CLIMB_PER_KM } from '../analysis/decoupling';
import { formatElapsed, formatPaceValue } from '../analysis/series';
import { elementWidth } from '../analysis/use-width';
import { DRIFT_MARGIN, driftGeometry, signedPct } from './drift-chart.geometry';

import { IconComponent } from '../../../shared/icon/icon.component';
import { formatPercent } from '../../../../utils/percent.util';

let nextId = 0;

/** What the readout above the chart shows: one moment, or the second half when idle. */
interface Readout {
  /** Elapsed clock of the hovered point; null for the second-half summary. */
  time: string | null;
  hr: number;
  output: string;
  unit: string;
  /** Altitude (m) at the moment; climbing per km (m/km) for the summary. */
  alt: number | null;
  altUnit: string;
  /** Heart rate minus output, in % of their first-half averages (the decoupling when idle). */
  gap: string;
  gapUp: boolean;
}

/**
 * Cardiac drift: heart rate and output (power, or speed for runs) across the steady part, each
 * as a deviation from its own first-half average on one shared axis. Both lines meet on the
 * zero line; when heart rate climbs while output holds, the shaded gap is the drift. The live
 * readout above gives the real values (bpm, W, min/km) and doubles as the legend.
 */
@Component({
  selector: 'app-drift-chart',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  templateUrl: './drift-chart.component.html',
  styleUrl: './drift-chart.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriftChartComponent {
  readonly data = input.required<DecouplingAnalysis>();

  readonly m = DRIFT_MARGIN;
  readonly clipId = `drift-clip-${nextId++}`;
  private readonly boxRef = viewChild<ElementRef<HTMLElement>>('box');
  private readonly width = elementWidth(() => this.boxRef());
  readonly height = computed(() => (this.width() < 500 ? 210 : 260));
  /** Index of the hovered (or keyboard-focused) point. */
  readonly hover = signal<number | null>(null);

  readonly geo = computed(() => driftGeometry(this.data(), this.width(), this.height()));

  /** Climbing per km when the run is hilly enough to blur the drift, else null. */
  readonly hillyClimb = computed(() => {
    const c = this.data().climbPerKm;
    return c != null && c > HILLY_CLIMB_PER_KM ? Math.round(c) : null;
  });

  readonly hoverGeo = computed(() => {
    const i = this.hover();
    const g = this.geo();
    const p = i == null ? undefined : this.data().points[i];
    if (!g || !p) return null;
    return { x: g.x(p.sec), yOut: g.y(p.outputPct), yHr: g.y(p.hrPct) };
  });

  readonly readout = computed<Readout>(() => {
    const d = this.data();
    const i = this.hover();
    const p = i == null ? undefined : d.points[i];
    const unit = d.usePower ? 'W' : '/km';
    const fmt = (v: number) =>
      d.usePower ? `${Math.round(v)}` : formatPaceValue(v > 0 ? 1000 / v : NaN);
    if (!p) {
      return {
        time: null,
        hr: Math.round(d.second.hr),
        output: fmt(d.second.output),
        unit,
        alt: d.climbPerKm == null ? null : Math.round(d.climbPerKm),
        altUnit: 'm/km',
        gap: `${d.pct > 0 ? '+' : d.pct < 0 ? '−' : ''}${formatPercent(Math.abs(d.pct), 1)}`,
        gapUp: d.level !== 'good',
      };
    }
    const gap = p.hrPct - p.outputPct;
    return {
      time: formatElapsed(p.sec),
      hr: Math.round(p.hr),
      output: fmt(p.output),
      unit,
      alt: altitudeAt(d, p.sec),
      altUnit: 'm',
      gap: signedPct(gap),
      gapUp: Math.round(gap) >= 5,
    };
  });

  onMove(e: PointerEvent): void {
    const g = this.geo();
    if (!g) return;
    const pts = this.data().points;
    let best = 0;
    for (let i = 1; i < pts.length; i++) {
      if (Math.abs(g.x(pts[i].sec) - e.offsetX) < Math.abs(g.x(pts[best].sec) - e.offsetX)) {
        best = i;
      }
    }
    this.hover.set(best);
  }

  /** Arrow keys walk the points, Home/End jump to the ends, Escape clears. */
  onKey(e: KeyboardEvent): void {
    const last = this.data().points.length - 1;
    const cur = this.hover();
    const next: Record<string, number | null> = {
      ArrowRight: cur == null ? 0 : Math.min(last, cur + 1),
      ArrowLeft: cur == null ? last : Math.max(0, cur - 1),
      Home: 0,
      End: last,
      Escape: null,
    };
    if (!(e.key in next)) return;
    e.preventDefault();
    this.hover.set(next[e.key]);
  }
}

/** Altitude at an elapsed second from the terrain profile, rounded to the metre. */
function altitudeAt(d: DecouplingAnalysis, sec: number): number | null {
  const t = d.terrain;
  if (!t.length) return null;
  let best = t[0];
  for (const p of t) if (Math.abs(p.sec - sec) < Math.abs(best.sec - sec)) best = p;
  return Math.round(best.alt);
}
