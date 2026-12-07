import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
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

  /** Marker position in percent of the chart (HTML dots stay round on a stretched SVG). */
  left(distance: number): number {
    return (this.geometry.xAt(distance) / this.geometry.width) * 100;
  }

  top(altitude: number): number {
    return (this.geometry.yAt(altitude) / this.geometry.height) * 100;
  }

  get gradientClass(): string {
    const g = this.gradientPct;
    if (g >= 8) return 'steep';
    if (g >= 4) return 'climb';
    if (g <= -3) return 'descent';
    return 'flat';
  }
}
