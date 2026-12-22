import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MiniMapGeometry, PlaceLabel, Point } from '../map-geometry';

/** Radius of the rider's halo plus a little air, and the height of a name, in map units. */
const RIDER_CLEAR = 12;
const NAME_H = 7;
const LETTER_W = 5;
/** A dot this close to the edge of the map would be cut by it: it is left out. */
const DOT_EDGE = 4;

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
  /** The key to its marks and colours, under the map. */
  @Input() legend = true;

  private boxOf = '';
  private box = { x: 0, y: 0, width: 0, height: 0 };

  private get view(): { x: number; y: number; width: number; height: number } {
    if (this.boxOf !== this.geometry.viewBox) {
      this.boxOf = this.geometry.viewBox;
      const [x, y, width, height] = this.boxOf.split(/[ ,]+/).map(Number);
      this.box = { x, y, width, height };
    }
    return this.box;
  }

  /** Is a dot of that radius drawn whole? Half a dot on the edge reads as a glitch. */
  whole(at: Point, margin = DOT_EDGE): boolean {
    const v = this.view;
    return (
      at.x >= v.x + margin &&
      at.x <= v.x + v.width - margin &&
      at.y >= v.y + margin &&
      at.y <= v.y + v.height - margin
    );
  }

  /**
   * Where a place's name is written. The geometry puts it beside the dot; while the rider's
   * marker is on that spot (at a start, through a village), the name moves above or below it.
   */
  labelFor(place: MiniMapGeometry['places'][number]): PlaceLabel | null {
    const label = place.label;
    const rider = this.rider;
    if (!label || !rider) return label;
    const width = place.name.length * LETTER_W;
    const left =
      label.anchor === 'start'
        ? label.x
        : label.anchor === 'end'
          ? label.x - width
          : label.x - width / 2;
    const clearX = left > rider.x + RIDER_CLEAR || left + width < rider.x - RIDER_CLEAR;
    const clearY = label.y < rider.y - RIDER_CLEAR || label.y - NAME_H > rider.y + RIDER_CLEAR;
    if (clearX || clearY) return label;
    const v = this.view;
    const above = rider.y - RIDER_CLEAR;
    const below = rider.y + RIDER_CLEAR + NAME_H;
    const fitsAbove = above - NAME_H >= v.y + 2;
    const fitsBelow = below <= v.y + v.height - 2;
    const wantAbove = label.y <= rider.y;
    const y = (wantAbove && fitsAbove) || !fitsBelow ? above : below;
    return { ...label, y };
  }

  get arrowRotation(): number {
    return (-this.heading * 180) / Math.PI;
  }
}
