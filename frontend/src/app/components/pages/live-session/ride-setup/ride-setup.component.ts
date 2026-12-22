import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ActiveSessionState } from '../../../../services/workout-execution.service';
import { isFreeRide } from '../../../../services/free-ride';
import { IconComponent } from '../../../shared/icon/icon.component';
import { UiIconName } from '../../../shared/icon/ui-icon.shapes';
import { localCareerStore } from '../grandma-game/engine/career';
import { WORLD_INDEX } from '../grandma-game/maps/world/world-map';
import { DEFAULT_START, regionOf, RouteStart } from '../grandma-game/maps/world/world-starts';
import { CareerCardComponent } from '../grandma-game/ui/career-card/career-card.component';
import { FirstRoadComponent } from '../grandma-game/ui/first-road/first-road.component';
import {
  PickerView,
  StartPickerComponent,
} from '../grandma-game/ui/start-picker/start-picker.component';
import { WondersBookComponent } from '../grandma-game/ui/wonders-book/wonders-book.component';
import { RideChartComponent } from '../ride-chart/ride-chart.component';
import { RovingRadiosDirective } from '../roving-radios.directive';

type SetupView = PickerView | 'wonders' | 'career';

/**
 * Setting off: on one side grandma's world, to choose where to start (and her book of wonders,
 * and what the rider has done in it so far); on the other the ride itself: the workout, the
 * first road, the sensors, and one Start button.
 */
@Component({
  selector: 'app-ride-setup',
  standalone: true,
  imports: [
    TranslatePipe,
    IconComponent,
    RideChartComponent,
    RovingRadiosDirective,
    StartPickerComponent,
    FirstRoadComponent,
    CareerCardComponent,
    WondersBookComponent,
  ],
  templateUrl: './ride-setup.component.html',
  styleUrl: './ride-setup.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RideSetupComponent {
  readonly state = input.required<ActiveSessionState>();
  /** Where in the world the ride starts. */
  readonly startPlace = input<RouteStart>(DEFAULT_START);
  readonly ftp = input<number | null>(null);
  /** Number of paired sensors sending data. */
  readonly connectedSensors = input(0);
  /** The game's strings are loaded: its world is only shown with them. */
  readonly gameStrings = input(true);
  readonly startPlaceChange = output<RouteStart>();
  readonly start = output<void>();
  readonly cancelled = output<void>();
  readonly openDevices = output<void>();

  readonly view = signal<SetupView>('map');
  readonly ways: { id: PickerView; icon: UiIconName; labelKey: string }[] = [
    { id: 'map', icon: 'route', labelKey: 'GRANDMA_GAME.PICK_BY_MAP' },
    { id: 'regions', icon: 'image', labelKey: 'GRANDMA_GAME.PICK_BY_REGION' },
    { id: 'climbs', icon: 'mountain', labelKey: 'GRANDMA_GAME.PICK_BY_CLIMB' },
  ];
  readonly pages: { id: SetupView; icon: UiIconName; labelKey: string }[] = [
    { id: 'wonders', icon: 'sparkles', labelKey: 'LIVE_SESSION.SETUP_TAB_WONDERS' },
    { id: 'career', icon: 'medal', labelKey: 'LIVE_SESSION.SETUP_TAB_CAREER' },
  ];
  /** The way to pick a start that is shown; null on the other pages. */
  readonly picker = computed<PickerView | null>(() => {
    const view = this.view();
    return view === 'wonders' || view === 'career' ? null : view;
  });

  /** The rider's career with grandma, as it stands when the page opens. */
  readonly career = localCareerStore().load();

  readonly free = computed(() => isFreeRide(this.state().training));
  readonly region = computed(() => regionOf(this.startPlace()));
  readonly placeName = computed(() => WORLD_INDEX.node(this.startPlace().node)?.name ?? '');
  readonly totalMinutes = computed(() =>
    Math.round(this.state().flatBlocks.reduce((sum, b) => sum + (b.durationSeconds || 0), 0) / 60),
  );
}
