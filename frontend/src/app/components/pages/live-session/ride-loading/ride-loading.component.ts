import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FocusWhenDirective } from '../focus-when.directive';
import { IconComponent } from '../../../shared/icon/icon.component';
import type { Region } from '../grandma-game/maps/world/world-types';
import { ride3dFiles } from '../grandma-game/ride3d/ride3d-files';
import { loadedShare, LoadingStep } from '../grandma-game/ride3d/loading-steps';

/** Tips grandma gives while the world gets ready (`GRANDMA_GAME.TIP_n`). */
export const TIP_COUNT = 8;
/** Once all is ready the rider sees it said for this long before pedalling sets off. */
const READY_BEAT_MS = 1400;

/** How far the ride is from ready: all of it (0..1), and what is being done. */
export interface RideLoading {
  done: number;
  step: LoadingStep;
}

/**
 * The wait before a ride, a screen of its own: a picture of the country it starts in, and a road
 * grandma rides from one end to the other while everything the ride will need is fetched, built
 * and drawn once. When all is there the rider sets off: by the button, or simply by pedalling.
 */
@Component({
  selector: 'app-ride-loading',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, IconComponent, FocusWhenDirective],
  templateUrl: './ride-loading.component.html',
  styleUrl: './ride-loading.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideLoadingComponent {
  readonly region = input.required<Region>();
  /** The place the ride starts from. */
  readonly place = input('');
  readonly progress = input<RideLoading>({ done: 0, step: 'files' });
  /** All is there: the ride may start. */
  readonly ready = input(false);
  /** The rider is turning the pedals. */
  readonly pedalling = input(false);
  /** The ride is on already (a page reloaded, a setting that builds the world again). */
  readonly riding = input(false);
  /** One tip a ride. */
  readonly tip = input(1);
  readonly go = output<void>();
  readonly back = output<void>();

  private readonly road = viewChild<ElementRef<SVGPathElement>>('road');

  readonly share = computed(() => {
    if (this.ready()) return 1;
    const files = this.fetched();
    const done = files ? loadedShare('files', files.done / files.total) : 0;
    return Math.min(1, Math.max(done, this.progress().done));
  });
  readonly percent = computed(() => Math.round(this.share() * 100));
  readonly stepKey = computed(
    () => 'GRANDMA_GAME.LOADING_STEP_' + this.progress().step.toUpperCase(),
  );
  /** What has been fetched so far, in MB; null once it is not what the ride waits for. */
  readonly fetched = computed(() => {
    const files = ride3dFiles().progress();
    if (this.progress().step !== 'files' || !files) return null;
    return { done: files.done / 1e6, total: files.total / 1e6 };
  });

  /** Where grandma is on the road, for the share done. */
  readonly rider = computed(() => {
    const path = this.road()?.nativeElement;
    // Browsers without a layout (the unit tests) cannot measure a path.
    if (!path?.getTotalLength) return 'translate(20 70)';
    const long = path.getTotalLength();
    const at = path.getPointAtLength(this.share() * long);
    const next = path.getPointAtLength(Math.min(long, this.share() * long + 2));
    const before = path.getPointAtLength(Math.max(0, this.share() * long - 2));
    const turn = (Math.atan2(next.y - before.y, next.x - before.x) * 180) / Math.PI;
    return `translate(${at.x} ${at.y}) rotate(${turn.toFixed(1)})`;
  });

  constructor() {
    effect((onCleanup) => {
      if (!this.ready() || !this.pedalling() || this.riding()) return;
      const start = setTimeout(() => this.go.emit(), READY_BEAT_MS);
      onCleanup(() => clearTimeout(start));
    });
  }
}
