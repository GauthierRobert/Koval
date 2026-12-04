import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { ProfileGeometry } from '../map-geometry';

/** Route elevation profile with live positions, gradient and distance to the summit. */
@Component({
  selector: 'app-elevation-profile',
  standalone: true,
  imports: [DecimalPipe, TranslateModule],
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
  @Input() toSummit: number | null = null;

  get gradientClass(): string {
    const g = this.gradientPct;
    if (g >= 8) return 'steep';
    if (g >= 4) return 'climb';
    if (g <= -3) return 'descent';
    return 'flat';
  }
}
