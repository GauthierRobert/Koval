import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import type { ClimbStatus } from '../../engine/climb-segments';
import { formatTimeMS } from '../../../../../shared/format/format.utils';
import { ProfileGeometry } from '../map-geometry';

/** Route elevation profile with live positions, gradient and distance to the summit. */
@Component({
  selector: 'app-elevation-profile',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, IconComponent],
  templateUrl: './elevation-profile.component.html',
  styleUrl: './elevation-profile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ElevationProfileComponent {
  @Input({ required: true }) geometry!: ProfileGeometry;
  @Input() riderDist = 0;
  @Input() grandmaDist = 0;
  @Input() gradientPct = 0;
  @Input() altitude = 0;
  @Input() grandmaAltitude = 0;
  @Input() toSummit: number | null = null;
  /** The timed climb under the wheels, if any. */
  @Input() climb: ClimbStatus | null = null;
  /** Lap distance of your ghost (null: none). */
  @Input() ghostDist: number | null = null;
  @Input() ghostAltitude = 0;

  get climbTime(): string {
    return formatTimeMS(Math.floor(this.climb?.elapsed ?? 0));
  }

  get climbBest(): string | null {
    const best = this.climb?.best;
    return best == null ? null : formatTimeMS(Math.round(best));
  }

  /** Ahead of your best time so far? Judged on the share of the climb already ridden. */
  get climbAhead(): boolean {
    return !!this.climb && this.climb.best !== null && this.climb.elapsed < this.climb.best;
  }

  /** Marker position in percent of the chart (HTML dots stay round on a stretched SVG). */
  left(distance: number): number {
    return (this.geometry.xAt(distance) / this.geometry.width) * 100;
  }

  top(altitude: number): number {
    return (this.geometry.yAt(altitude) / this.geometry.height) * 100;
  }

  /** A dot's place on the chart, as a translation of a track the chart's size. */
  at(distance: number, altitude: number): string {
    return `translate(${this.left(distance)}%, ${this.top(altitude)}%)`;
  }

  get gradientClass(): string {
    const g = this.gradientPct;
    if (g >= 8) return 'steep';
    if (g >= 4) return 'climb';
    if (g <= -3) return 'descent';
    return 'flat';
  }
}
