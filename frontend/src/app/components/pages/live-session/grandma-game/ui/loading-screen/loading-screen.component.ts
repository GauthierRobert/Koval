import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import type { Region } from '../../maps/world/world-types';

/** Tips grandma gives while the world builds (`GRANDMA_GAME.TIP_n`). */
export const TIP_COUNT = 8;

/**
 * Shown while the world is built: the starting region's own sky as a backdrop, its name and
 * description, a tip about the game, and the real build progress.
 */
@Component({
  selector: 'app-loading-screen',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, IconComponent],
  templateUrl: './loading-screen.component.html',
  styleUrl: './loading-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadingScreenComponent {
  /** Build progress 0..1; null before the build has started (the bar then only pulses). */
  @Input() progress: number | null = null;
  /** One tip per ride: picked by the host so it does not change mid-load. */
  @Input() tip = 1;

  sky = '';
  ground = '';
  route!: Region;

  @Input({ required: true }) set region(region: Region) {
    this.route = region;
    const [top, horizon] = region.poster.sky;
    this.sky = `linear-gradient(180deg, ${top} 0%, ${horizon} 100%)`;
    this.ground = region.poster.ground;
  }
}
