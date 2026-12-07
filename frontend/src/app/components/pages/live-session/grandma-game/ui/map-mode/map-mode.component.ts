import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { MiniMapComponent } from '../mini-map/mini-map.component';
import { MiniMapGeometry, Point } from '../map-geometry';

/** 2D fallback when 3D is unavailable: big map, race bar and grandma's quotes. */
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
  @Input() rider: Point | null = null;
  @Input() grandma: Point | null = null;
  @Input() heading = 0;
  /** Metres you lead grandma by. */
  @Input() gap = 0;
  @Input() quoteKey = '';
  @Output() retry3d = new EventEmitter<void>();

  /** Rider position on the race bar, grandma sits in the middle. */
  get riderLeft(): number {
    return Math.min(95, Math.max(5, 50 + this.gap / 2));
  }
}
