/**
 * Time of day and weather for a ride. An ambiance only changes the light (see the sketch
 * looks' LIGHTS): same world, same cost; a different ride.
 */

export type Ambiance = 'day' | 'morning' | 'golden' | 'overcast' | 'dusk';
export type AmbiancePreference = Ambiance | 'auto';

export const AMBIANCES: readonly Ambiance[] = ['day', 'morning', 'golden', 'overcast', 'dusk'];
export const AMBIANCE_PREFERENCES: readonly AmbiancePreference[] = ['auto', ...AMBIANCES];

/** `auto` takes these in turn, ride after ride: mostly fair weather, a surprise now and then. */
const AUTO_CYCLE: readonly Ambiance[] = ['day', 'golden', 'morning', 'day', 'overcast', 'dusk'];

export function resolveAmbiance(preference: AmbiancePreference, rideNumber: number): Ambiance {
  if (preference !== 'auto') return preference;
  return AUTO_CYCLE[((rideNumber % AUTO_CYCLE.length) + AUTO_CYCLE.length) % AUTO_CYCLE.length];
}
