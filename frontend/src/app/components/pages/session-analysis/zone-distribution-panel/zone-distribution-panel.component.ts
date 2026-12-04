import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { ZoneSystem } from '../../../../services/zone';
import { formatZoneDuration } from '../session-analysis.utils';
import type { IntensityProfile } from '../session-overview.utils';

export interface ZoneDistEntry {
  label: string;
  description: string;
  color: string;
  seconds: number;
  percentage: number;
}

interface DonutArc {
  entry: ZoneDistEntry;
  /** stroke-dasharray / dashoffset on a circle of circumference {@link CIRCUMFERENCE}. */
  dash: string;
  offset: number;
}

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Visual gap between donut arcs, in px along the circle. */
const ARC_GAP = 2;

/**
 * Time-in-zone panel: a donut and a bar list that share hover state, plus the low / moderate /
 * high intensity split. Clicking a zone filters the time-series chart (same state as the chart's
 * zone chips), so the athlete can see where in the session that zone happened.
 */
@Component({
  selector: 'app-zone-distribution-panel',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './zone-distribution-panel.component.html',
  styleUrl: './zone-distribution-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneDistributionPanelComponent implements OnChanges {
  @Input({ required: true }) zoneDistribution: ZoneDistEntry[] = [];
  @Input() userZoneSystems: ZoneSystem[] = [];
  @Input() currentZoneSystemId: string | null = null;
  /** Zones currently filtering the chart; empty = no filter. */
  @Input() activeZones: Set<string> | null = null;
  @Input() intensity: IntensityProfile | null = null;

  @Output() zoneSystemChange = new EventEmitter<string | null>();
  @Output() zoneToggled = new EventEmitter<string>();
  @Output() zonesCleared = new EventEmitter<void>();

  readonly circumference = CIRCUMFERENCE;
  readonly radius = RADIUS;
  arcs: DonutArc[] = [];
  totalSeconds = 0;
  maxPct = 1;

  /** Zone under the pointer (donut or row) — plain local UI state. */
  hovered: string | null = null;

  ngOnChanges(): void {
    this.totalSeconds = this.zoneDistribution.reduce((s, z) => s + z.seconds, 0);
    this.maxPct = Math.max(1, ...this.zoneDistribution.map((z) => z.percentage));
    let cursor = 0;
    this.arcs = [];
    for (const z of this.zoneDistribution) {
      if (z.seconds <= 0 || this.totalSeconds <= 0) continue;
      const len = (z.seconds / this.totalSeconds) * CIRCUMFERENCE;
      const visible = Math.max(0.5, len - ARC_GAP);
      this.arcs.push({
        entry: z,
        dash: `${visible} ${CIRCUMFERENCE - visible}`,
        offset: -cursor,
      });
      cursor += len;
    }
  }

  get hoveredEntry(): ZoneDistEntry | null {
    return this.zoneDistribution.find((z) => z.label === this.hovered) ?? null;
  }

  get hasFilter(): boolean {
    return !!this.activeZones && this.activeZones.size > 0;
  }

  isActive(label: string): boolean {
    return !this.hasFilter || this.activeZones!.has(label);
  }

  onZoneSystemChange(value: string | null): void {
    this.zoneSystemChange.emit(value || null);
  }

  formatZoneDuration = formatZoneDuration;
}
