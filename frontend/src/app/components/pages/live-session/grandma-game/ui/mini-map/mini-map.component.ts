import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MiniMapGeometry, Point } from '../map-geometry';

/** North-up overview of the route with you, grandma and the landmarks. */
@Component({
  selector: 'app-mini-map',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './mini-map.component.html',
  styleUrl: './mini-map.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MiniMapComponent {
  @Input({ required: true }) geometry!: MiniMapGeometry;
  @Input() rider: Point | null = null;
  @Input() grandma: Point | null = null;
  /** The ghost of your best ride on this route, when there is one. */
  @Input() ghost: Point | null = null;
  /** Heading of the rider, radians (0 = east), drawn as a small arrow. */
  @Input() heading = 0;

  get arrowRotation(): number {
    return (-this.heading * 180) / Math.PI;
  }
}
