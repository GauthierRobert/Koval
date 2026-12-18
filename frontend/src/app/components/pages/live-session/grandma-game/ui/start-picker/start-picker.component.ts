import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { UiIconName } from '../../../../../shared/icon/ui-icon.shapes';
import { RouteCareer, visited } from '../../engine/career';
import { designOf } from '../../maps/world/road-design';
import { monumentClimb, MonumentClimbId } from '../../maps/world/monument-climbs';
import { WORLD, WORLD_INDEX } from '../../maps/world/world-map';
import { REGIONS, REGION_IDS } from '../../maps/world/world-regions';
import { REGION_STARTS, RouteStart } from '../../maps/world/world-starts';
import { Region, RegionId } from '../../maps/world/world-types';
import { ClimbFiguresComponent } from '../climb-figures/climb-figures.component';
import { RovingRadiosDirective } from '../../../roving-radios.directive';
import { WorldMapComponent } from './world-map/world-map.component';

export interface RegionCard {
  region: Region;
  sky: string;
}

export interface FirstRoad {
  id: string;
  to: string;
  regionKey: string | null;
  km: number;
  /** The famous climb the road ends with, ridden from here. */
  climb?: MonumentClimbId;
}

/** A climb of the Monuments and the start that leads to its foot. */
export interface FamousClimb {
  id: MonumentClimbId;
  name: string;
  race: string;
  start: RouteStart;
}

/** The three ways to choose where to start. */
type PickerView = 'map' | 'regions' | 'climbs';

const FAMOUS_CLIMBS: FamousClimb[] = WORLD.roads.flatMap((road) => {
  if (!road.climb) return [];
  const climb = monumentClimb(road.climb);
  return [
    {
      id: road.climb,
      name: climb.name,
      race: climb.race,
      start: { node: road.from, road: road.id },
    },
  ];
});

/**
 * Where the ride starts in the world: a region (its painted card), or any place on the map,
 * and the first road to take from it (or the one the game picks). The ride then goes on
 * from junction to junction for as long as the rider pedals.
 */
@Component({
  selector: 'app-start-picker',
  standalone: true,
  imports: [
    DecimalPipe,
    TranslatePipe,
    IconComponent,
    ClimbFiguresComponent,
    RovingRadiosDirective,
    WorldMapComponent,
  ],
  templateUrl: './start-picker.component.html',
  styleUrl: './start-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartPickerComponent {
  /** What the rider has done in each region (none: nothing is marked). */
  @Input() ridden: Record<string, RouteCareer> = {};
  /** The famous climbs already ridden to the top. */
  @Input() summits: readonly string[] = [];
  @Output() startChange = new EventEmitter<RouteStart>();

  readonly difficultyDots = [1, 2, 3];
  readonly famous = FAMOUS_CLIMBS;
  readonly views: { id: PickerView; icon: UiIconName; labelKey: string }[] = [
    { id: 'map', icon: 'route', labelKey: 'GRANDMA_GAME.PICK_BY_MAP' },
    { id: 'regions', icon: 'image', labelKey: 'GRANDMA_GAME.PICK_BY_REGION' },
    { id: 'climbs', icon: 'mountain', labelKey: 'GRANDMA_GAME.PICK_BY_CLIMB' },
  ];
  view: PickerView = 'map';
  readonly cards: RegionCard[] = REGION_IDS.map((id) => {
    const region = REGIONS[id];
    const [top, horizon] = region.poster.sky;
    return {
      region,
      sky: `linear-gradient(180deg, ${top} 0%, ${horizon} 70%, ${region.poster.ground} 100%)`,
    };
  });

  selected: RouteStart = { node: 'P1', road: null };
  regionId: RegionId = 'polder';
  placeName = '';
  roads: FirstRoad[] = [];
  /** Roads leaving the chosen place, highlighted on the map. */
  leaving = new Set<string>();

  @Input() set start(start: RouteStart) {
    const node = WORLD_INDEX.node(start.node) ?? WORLD_INDEX.node('P1')!;
    this.selected = { node: node.id, road: start.road ?? null };
    this.regionId = node.region;
    this.placeName = node.name;
    this.roads = WORLD_INDEX.roadsAt(node.id).map((road) => {
      const to = WORLD_INDEX.otherEnd(road, node.id);
      return {
        id: road.id,
        to: to.name,
        regionKey: to.region === node.region ? null : REGIONS[to.region].nameKey,
        km: designOf(road).length / 1000,
        climb: road.from === node.id ? road.climb : undefined,
      };
    });
    this.leaving = new Set(this.roads.map((r) => r.id));
  }

  get anyRidden(): boolean {
    return Object.keys(this.ridden).length > 0;
  }

  isVisited(id: RegionId): boolean {
    return visited(this.ridden, id);
  }

  pickRegion(id: RegionId): void {
    this.emit({ node: REGION_STARTS[id], road: null });
  }

  pickPlace(node: string): void {
    this.emit({ node, road: null });
  }

  pickRoad(road: string | null): void {
    this.emit({ node: this.selected.node, road });
  }

  /** Starts where the road to a famous climb leaves, on that road. */
  pickClimb(climb: FamousClimb): void {
    this.emit({ ...climb.start });
  }

  private emit(start: RouteStart): void {
    this.start = start;
    this.startChange.emit(start);
  }
}
