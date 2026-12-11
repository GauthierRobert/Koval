import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import type { HudSnapshot } from '../../engine/game-session';
import type { RideMarkers } from '../../ride-markers';
import { ElevationProfileComponent } from '../elevation-profile/elevation-profile.component';
import { MiniMapComponent } from '../mini-map/mini-map.component';

/** The cards on the right edge of the ride: where am I (map) and what is coming (profile). */
@Component({
  selector: 'app-ride-side-stack',
  standalone: true,
  imports: [MiniMapComponent, ElevationProfileComponent],
  templateUrl: './side-stack.component.html',
  styleUrl: './side-stack.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideSideStackComponent {
  @Input({ required: true }) hud!: HudSnapshot;
  @Input({ required: true }) markers!: RideMarkers;
  /** False when the big map already fills the screen (the browser cannot draw the ride). */
  @Input() showMap = true;
}
