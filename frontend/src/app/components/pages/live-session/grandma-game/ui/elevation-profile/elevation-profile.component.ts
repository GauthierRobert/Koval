import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import type { ClimbStatus } from '../../engine/climb-segments';
import { formatTimeMS } from '../../../../../shared/format/format.utils';
import {
  MONUMENT_CLIMB_IDS,
  monumentClimb,
  MonumentClimbId,
} from '../../maps/world/monument-climbs';
import { signedIn } from '../../game-typography';
import { ClimbFiguresComponent } from '../climb-figures/climb-figures.component';
import { ProfileGeometry } from '../map-geometry';

/** Below this many metres between the lowest and the highest point, the road is drawn flat. */
const FLAT_RANGE_M = 5;
const NBSP = '\u00a0';

/** Route elevation profile with live positions, gradient and distance to the summit. */
@Component({
  selector: 'app-elevation-profile',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, IconComponent, ClimbFiguresComponent],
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

  private famousName: string | undefined;
  private famousId: MonumentClimbId | null = null;

  /** The famous climb or cobbled sector being ridden, to show its figures (null: none). */
  get famous(): MonumentClimbId | null {
    const name = this.climb?.name;
    if (name !== this.famousName) {
      this.famousName = name;
      this.famousId =
        (name && MONUMENT_CLIMB_IDS.find((id) => monumentClimb(id).name === name)) || null;
    }
    return this.famousId;
  }

  /** A road that rises and falls by a metre or two is flat: no waves drawn for it. */
  get flat(): boolean {
    return this.geometry.maxZ - this.geometry.minZ < FLAT_RANGE_M;
  }

  private get flatY(): number {
    return this.geometry.yAt((this.geometry.minZ + this.geometry.maxZ) / 2);
  }

  get line(): string {
    return this.flat ? `M0 ${this.flatY}L${this.geometry.width} ${this.flatY}` : this.geometry.line;
  }

  get area(): string {
    const { width, height } = this.geometry;
    return this.flat ? `${this.line}L${width} ${height}L0 ${height}Z` : this.geometry.area;
  }

  /** Lowest and highest point in view: `−30 / −2 m`, or one figure when they are the same. */
  get range(): string {
    const low = signedIn(this.geometry.minZ);
    const high = signedIn(this.geometry.maxZ);
    return low === high || this.flat ? `${high}${NBSP}m` : `${low} / ${high}${NBSP}m`;
  }

  signed(value: number): string {
    return signedIn(value);
  }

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
    const y = this.flat ? this.flatY : this.geometry.yAt(altitude);
    return (y / this.geometry.height) * 100;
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
