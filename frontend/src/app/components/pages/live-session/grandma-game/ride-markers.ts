import { signal } from '@angular/core';
import type { GameSession, HudSnapshot } from './engine/game-session';
import type { RouteMap } from './maps/map-types';
import * as geo from './ui/map-geometry';

/** Where the riders are on the route's map and profile, for the overlay cards. */
export class RideMarkers {
  readonly miniMap = signal<geo.MiniMapGeometry | null>(null);
  readonly profile = signal<geo.ProfileGeometry | null>(null);
  readonly rider = signal<geo.Point | null>(null);
  readonly grandma = signal<geo.Point | null>(null);
  readonly ghost = signal<geo.Point | null>(null);
  readonly heading = signal(0);

  start(map: RouteMap, session: GameSession): void {
    this.miniMap.set(geo.miniMapGeometry(map, session.track));
    this.profile.set(geo.profileGeometry(map, session.track, session.climbs));
  }

  refresh(session: GameSession, hud: HudSnapshot): void {
    const track = session.track;
    const miniMap = this.miniMap();
    const r = track.sample(session.race.riderDist);
    const g = track.sample(session.race.grandmaDist);
    this.rider.set(miniMap?.project(r.x, r.y) ?? null);
    this.grandma.set(miniMap?.project(g.x, g.y) ?? null);
    const ghost = hud.ghost && miniMap ? track.sample(hud.ghost.lapDistance) : null;
    this.ghost.set(ghost && miniMap ? miniMap.project(ghost.x, ghost.y) : null);
    this.heading.set(r.heading);
  }
}
