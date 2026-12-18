import { signal } from '@angular/core';
import type { GameSession, HudSnapshot } from './engine/game-session';
import type { JunctionView } from './ui/junction-card/junction-card.component';
import { junctionView } from './ui/junction-card/junction-view';
import * as geo from './ui/map-geometry';

/** The mini-map is redrawn around the rider once they have moved this far, metres. */
const RECENTRE_M = 700;
/** The profile slides on every this many metres. */
const PROFILE_STEP_M = 200;
const PROFILE_BEHIND_M = 500;
const PROFILE_AHEAD_M = 4500;

/**
 * Where the riders are on the map around them and on the road's profile, and the junction
 * ahead, for the overlay cards. Both follow the rider: the world is far too big to be shown whole.
 */
export class RideMarkers {
  readonly miniMap = signal<geo.MiniMapGeometry | null>(null);
  readonly profile = signal<geo.ProfileGeometry | null>(null);
  readonly rider = signal<geo.Point | null>(null);
  readonly grandma = signal<geo.Point | null>(null);
  readonly ghost = signal<geo.Point | null>(null);
  readonly heading = signal(0);
  /** The junction ahead, for its card (null while it is still far). */
  readonly junction = signal<JunctionView | null>(null);
  private centre: geo.Point = { x: Number.NaN, y: 0 };
  private profileAt = Number.NaN;
  private version = -1;

  start(session: GameSession): void {
    this.centre = { x: Number.NaN, y: 0 };
    this.profileAt = Number.NaN;
    this.version = -1;
    this.miniMap.set(null);
    this.profile.set(null);
    this.follow(session);
  }

  refresh(session: GameSession, hud: HudSnapshot): void {
    this.follow(session);
    const track = session.track;
    const miniMap = this.miniMap();
    const r = track.sample(session.race.riderDist);
    const g = track.sample(session.race.grandmaDist);
    this.rider.set(miniMap?.project(r.x, r.y) ?? null);
    this.grandma.set(miniMap?.project(g.x, g.y) ?? null);
    const ghost = hud.ghost && miniMap ? track.sample(hud.ghost.lapDistance) : null;
    this.ghost.set(ghost && miniMap ? miniMap.project(ghost.x, ghost.y) : null);
    this.heading.set(r.heading);
    this.junction.set(junctionView(session));
  }

  private follow(session: GameSession): void {
    const track = session.track;
    const d = session.race.riderDist;
    const changed = track.version !== this.version;
    this.version = track.version;
    const here = track.sample(d);
    if (changed || !(Math.hypot(here.x - this.centre.x, here.y - this.centre.y) < RECENTRE_M)) {
      this.centre = { x: here.x, y: here.y };
      this.miniMap.set(geo.miniMapGeometry(track, this.centre));
    }
    if (changed || !(Math.abs(d - this.profileAt) < PROFILE_STEP_M)) {
      this.profileAt = d;
      const from = Math.max(0, d - PROFILE_BEHIND_M);
      const to = Math.min(track.end, from + PROFILE_BEHIND_M + PROFILE_AHEAD_M);
      this.profile.set(geo.profileGeometry(track, session.climbs, from, to));
    }
  }
}
