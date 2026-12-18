import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { MiniMapComponent } from '../mini-map/mini-map.component';
import type { RideMarkers } from '../../ride-markers';
import { MiniMapGeometry } from '../map-geometry';

/** 2D fallback when the browser cannot draw the ride: a board with the map, the race and her words. */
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

  /** Who leads, in words (within a couple of metres: side by side). */
  get gapKey(): string {
    if (Math.abs(this.gap) < 3) return 'GRANDMA_GAME.LABEL_TOGETHER';
    return this.gap > 0 ? 'GRANDMA_GAME.MAP_MODE_AHEAD' : 'GRANDMA_GAME.MAP_MODE_BEHIND';
  }

  get gapMetres(): number {
    return Math.round(Math.abs(this.gap));
  }

  /** Your place on the race bar, in percent of its width: grandma sits in the middle. */
  get riderLeft(): number {
    return Math.min(100, Math.max(0, 50 + this.gap / 2));
  }
}
