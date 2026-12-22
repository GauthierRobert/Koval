import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RovingRadiosDirective } from '../../../roving-radios.directive';
import type { MonumentClimbId } from '../../maps/world/monument-climbs';
import { designOf } from '../../maps/world/road-design';
import { WORLD_INDEX } from '../../maps/world/world-map';
import { REGIONS } from '../../maps/world/world-regions';
import type { RouteStart } from '../../maps/world/world-starts';
import { ClimbFiguresComponent } from '../climb-figures/climb-figures.component';

interface FirstRoad {
  id: string;
  to: string;
  /** The region it leads into, when it leaves this one. */
  regionKey: string | null;
  km: number;
  /** The famous climb the road ends with, ridden from here. */
  climb?: MonumentClimbId;
}

/** The roads that leave the chosen place: which one the ride takes first, or grandma's choice. */
@Component({
  selector: 'app-first-road',
  standalone: true,
  imports: [DecimalPipe, TranslatePipe, ClimbFiguresComponent, RovingRadiosDirective],
  templateUrl: './first-road.component.html',
  styleUrl: './first-road.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FirstRoadComponent {
  readonly start = input.required<RouteStart>();
  readonly startChange = output<RouteStart>();

  readonly roads = computed<FirstRoad[]>(() => {
    const node = WORLD_INDEX.node(this.start().node);
    if (!node) return [];
    return WORLD_INDEX.roadsAt(node.id).map((road) => {
      const to = WORLD_INDEX.otherEnd(road, node.id);
      return {
        id: road.id,
        to: to.name,
        regionKey: to.region === node.region ? null : REGIONS[to.region].nameKey,
        km: designOf(road).length / 1000,
        climb: road.from === node.id ? road.climb : undefined,
      };
    });
  });

  pick(road: string | null): void {
    this.startChange.emit({ node: this.start().node, road });
  }
}
