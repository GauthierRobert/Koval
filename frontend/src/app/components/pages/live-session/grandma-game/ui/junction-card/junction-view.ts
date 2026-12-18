import type { GameSession } from '../../engine/game-session';
import { LOCK_M } from '../../engine/world-route';
import { REGIONS } from '../../maps/world/world-regions';
import type { JunctionView } from './junction-card.component';

/** The junction card shows once the choice is this close to being made for the rider. */
const JUNCTION_SHOWN_M = 4000;

/** The junction ahead for its card; null while it is still far. */
export function junctionView(session: GameSession): JunctionView | null {
  const route = session.track;
  const d = session.race.riderDist;
  const j = route.junction;
  const toDecide = j.at - LOCK_M - d;
  if (toDecide > JUNCTION_SHOWN_M) return null;
  const here = j.node.region;
  const turn = route.nextTurn(d);
  return {
    place: j.node.name,
    distance: Math.max(0, j.at - d),
    toDecide: Math.max(0, toDecide),
    options: j.options.map((o) => ({
      name: o.to.name,
      regionKey: REGIONS[o.to.region].nameKey,
      turn: o.turn,
      newRegion: o.to.region !== here,
      climb: o.reverse ? undefined : o.road.climb,
    })),
    chosen: j.chosen,
    byUser: j.byUser,
    next:
      turn && turn.at < j.at && turn.turn !== 'straight'
        ? { turn: turn.turn, name: turn.to.name, distance: turn.at - d }
        : null,
  };
}
