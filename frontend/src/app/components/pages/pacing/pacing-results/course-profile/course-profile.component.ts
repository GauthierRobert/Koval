import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PacingSegment } from '../../../../../services/pacing.service';
import { TerrainSection } from '../../pacing-terrain-sections';
import { formatPacingClock } from '../pacing-results.format';
import {
  buildProfileGeometry,
  formatMetric,
  metricValue,
  ProfileMetric,
  segmentIndexAt,
  VIEW_H,
  VIEW_W,
} from './course-profile.geometry';
import { formatFixed } from '../../../../shared/format/format.utils';

/**
 * Elevation profile coloured by terrain section, with the plan's target (power, speed or pace) drawn on top:
 * a thin line per segment and a bold step per section. Hovering reports the segment under the pointer.
 */
@Component({
  selector: 'app-course-profile',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './course-profile.component.html',
  styleUrl: './course-profile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CourseProfileComponent {
  readonly segments = input.required<PacingSegment[]>();
  readonly sections = input.required<TerrainSection[]>();
  readonly metric = input<ProfileMetric>('power');
  readonly hoverIndex = input<number | null>(null);
  readonly highlightedSection = input<number | null>(null);
  readonly hoverIndexChange = output<number | null>();

  readonly viewBox = `0 0 ${VIEW_W} ${VIEW_H}`;
  readonly geometry = computed(() =>
    buildProfileGeometry(this.segments(), this.sections(), this.metric()),
  );

  /** Section index under focus: the hovered row, else the section holding the hovered segment. */
  readonly focusSection = computed(() => {
    const row = this.highlightedSection();
    if (row != null) return row;
    const i = this.hoverIndex();
    if (i == null) return null;
    const found = this.sections().findIndex((s) => i >= s.segmentStart && i <= s.segmentEnd);
    return found >= 0 ? found : null;
  });

  readonly hover = computed(() => {
    const i = this.hoverIndex();
    const segments = this.segments();
    if (i == null || !segments[i]) return null;
    const seg = segments[i];
    const total = segments[segments.length - 1].endDistance;
    let clock = 0;
    for (let k = 0; k <= i; k++) clock += segments[k].estimatedSegmentTime;
    const left = ((seg.startDistance + seg.endDistance) / 2 / total) * 100;
    const metric = this.metric();
    const value = metricValue(seg, metric);
    const speed = metricValue(seg, 'speed');
    return {
      left,
      flip: left > 70,
      km: formatFixed(seg.startDistance / 1000, 1),
      clock: formatPacingClock(clock),
      target: value != null && metric !== 'speed' ? formatMetric(value, metric) : null,
      speed: speed != null ? formatMetric(speed, 'speed') : null,
      grade: `${seg.gradient > 0 ? '+' : ''}${formatFixed(seg.gradient, 1)}%`,
      elevation: `${Math.round(seg.elevation)} m`,
      isPace: metric === 'pace',
    };
  });

  onPointerMove(event: PointerEvent): void {
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    if (!rect.width) return;
    const index = segmentIndexAt(this.segments(), (event.clientX - rect.left) / rect.width);
    if (index !== this.hoverIndex()) this.hoverIndexChange.emit(index);
  }

  onPointerLeave(): void {
    this.hoverIndexChange.emit(null);
  }
}
