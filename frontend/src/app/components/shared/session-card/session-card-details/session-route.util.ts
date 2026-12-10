import { RouteCoordinate } from '../../../../services/pacing.service';

/** A session's route with the figures shown under its map. */
export interface SessionRouteView {
  coordinates: RouteCoordinate[];
  distanceKm: string;
  elevationGain: number;
}

/** Null when there is no route to show (fewer than two points). */
export function sessionRouteView(
  coordinates: RouteCoordinate[] | null | undefined,
): SessionRouteView | null {
  if (!coordinates || coordinates.length === 0) return null;
  let gain = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const diff = coordinates[i].elevation - coordinates[i - 1].elevation;
    if (diff > 0) gain += diff;
  }
  return {
    coordinates,
    distanceKm: (coordinates[coordinates.length - 1].distance / 1000).toFixed(1),
    elevationGain: Math.round(gain),
  };
}
