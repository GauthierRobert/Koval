import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { MiniMapComponent } from '../mini-map/mini-map.component';
import type { RideMarkers } from '../../ride-markers';
import { MiniMapGeometry } from '../map-geometry';

/** 2D fallback when the browser cannot draw the ride: big map, race bar and grandma's quotes. */
@Component({
  selector: 'app-map-mode',
  standalone: true,
  imports: [TranslatePipe, MiniMapComponent, IconComponent],
  templateUrl: './map-mode.component.html',
  styleUrl: './map-mode.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapModeComponent {
  @Input({ required: true }) geometry!: MiniMapGeometry;
  @Input({ required: true }) markers!: RideMarkers;
  /** Metres you lead grandma by. */
  @Input() gap = 0;
  @Input() quoteKey = '';
  @Output() retryScene = new EventEmitter<void>();

  /** Rider position on the race bar, grandma sits in the middle. */
  get riderLeft(): number {
    return Math.min(95, Math.max(5, 50 + this.gap / 2));
  }
}
