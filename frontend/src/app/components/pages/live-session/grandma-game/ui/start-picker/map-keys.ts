import type { Point } from '../map-geometry';

export interface MapPlace {
  id: string;
  at: Point;
}

const DIRECTIONS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/**
 * The place an arrow key leads to on the map: the nearest one that way, a place straight
 * ahead winning over a closer one far off to the side. Null when the key is not an arrow
 * or nothing lies that way.
 */
export function neighbourPlace(
  places: readonly MapPlace[],
  from: string,
  key: string,
): string | null {
  const dir = DIRECTIONS[key];
  const here = places.find((p) => p.id === from);
  if (!dir || !here) return null;
  let best: string | null = null;
  let bestCost = Infinity;
  for (const place of places) {
    if (place === here) continue;
    const dx = place.at.x - here.at.x;
    const dy = place.at.y - here.at.y;
    const along = dx * dir.x + dy * dir.y;
    const across = Math.abs(dx * dir.y - dy * dir.x);
    // Within a wide cone that way; what is more sideways than ahead is another key's.
    if (along <= 0 || across > 2 * along) continue;
    const cost = along + 2 * across;
    if (cost < bestCost) {
      bestCost = cost;
      best = place.id;
    }
  }
  return best;
}

/** The place nearest to a point of the map, within `reach` (map units); null beyond. */
export function nearestPlace(places: readonly MapPlace[], at: Point, reach: number): string | null {
  let best: string | null = null;
  let bestD = reach;
  for (const place of places) {
    const d = Math.hypot(place.at.x - at.x, place.at.y - at.y);
    if (d <= bestD) {
      bestD = d;
      best = place.id;
    }
  }
  return best;
}
