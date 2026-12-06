import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { MapId } from '../../maps/map-types';
import { RouteSummary } from '../map-geometry';

/** A route card with a little painted poster: its sky, its far hills and its climb profile. */
export interface RouteCard {
  route: RouteSummary;
  sky: string;
  ridge: string;
  hills: string;
  water: string | null;
}

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Choose one of the hardcoded routes before riding. */
@Component({
  selector: 'app-route-picker',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe],
  templateUrl: './route-picker.component.html',
  styleUrl: './route-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoutePickerComponent {
  @Input() selectedId: MapId = 'polder';
  @Input() canCancel = false;
  /** Lifetime cookies won with grandma. */
  @Input() jarTotal = 0;
  @Output() selectedIdChange = new EventEmitter<MapId>();
  @Output() ride = new EventEmitter<MapId>();
  @Output() back = new EventEmitter<void>();

  readonly difficultyDots = [1, 2, 3];
  cards: RouteCard[] = [];

  @Input({ required: true }) set routes(routes: RouteSummary[]) {
    this.cards = routes.map((route) => {
      const t = route.map.theme;
      return {
        route,
        sky: `linear-gradient(180deg, ${hex(t.skyTop)} 0%, ${hex(t.skyHorizon)} 62%, ${hex(t.fog)} 100%)`,
        ridge: hex(t.grass),
        hills: hex(t.horizon.color),
        water: t.water ? hex(t.water.color) : null,
      };
    });
  }

  select(id: MapId): void {
    this.selectedId = id;
    this.selectedIdChange.emit(id);
  }
}
