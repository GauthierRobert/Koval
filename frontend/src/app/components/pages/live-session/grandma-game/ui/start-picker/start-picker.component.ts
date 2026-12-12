import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../../shared/icon/icon.component';
import { RouteCareer, visited } from '../../engine/career';
import { designOf } from '../../maps/world/road-design';
import { WORLD_INDEX } from '../../maps/world/world-map';
import { REGIONS, REGION_IDS } from '../../maps/world/world-regions';
import { REGION_STARTS, RouteStart } from '../../maps/world/world-starts';
import { Region, RegionId } from '../../maps/world/world-types';
import { WorldGeometry, worldGeometry } from '../map-geometry';

export interface RegionCard {
  region: Region;
  sky: string;
}

export interface FirstRoad {
  id: string;
  to: string;
  regionKey: string | null;
  km: number;
}

/**
 * Where the ride starts in the world: a region (its painted card), or any place on the map,
 * and the first road to take from it (or the one the game picks). The ride then goes on
 * from junction to junction for as long as the rider pedals.
 */
@Component({
  selector: 'app-start-picker',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, IconComponent],
  templateUrl: './start-picker.component.html',
  styleUrl: './start-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StartPickerComponent {
  /** What the rider has done in each region (none: nothing is marked). */
  @Input() ridden: Record<string, RouteCareer> = {};
  @Output() startChange = new EventEmitter<RouteStart>();

  readonly difficultyDots = [1, 2, 3];
  readonly world: WorldGeometry = worldGeometry();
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

  private emit(start: RouteStart): void {
    this.start = start;
    this.startChange.emit(start);
  }
}
