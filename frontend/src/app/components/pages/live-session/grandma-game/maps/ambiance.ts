import { MapTheme, RouteMap } from './map-types';

/**
 * Time of day and weather for a ride. An ambiance only changes the light: sun position and
 * colour, sky, fog and exposure. Same world, same shaders, same cost; a different ride.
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

interface Look {
  sunElevation?: number;
  /** Degrees added to the route's sun azimuth. */
  sunTurn?: number;
  /** Colour to blend towards, and how far (0..1). */
  sun?: [number, number];
  skyTop?: [number, number];
  skyHorizon?: [number, number];
  fog?: [number, number];
  fogNear?: number;
  fogFar?: number;
  cloudCover?: (base: number) => number;
  exposure?: number;
}

const LOOKS: Record<Ambiance, Look> = {
  day: {},
  morning: {
    sunElevation: 14,
    sunTurn: -70,
    sun: [0xffd9b8, 0.8],
    skyTop: [0x86b8e8, 0.35],
    skyHorizon: [0xffe3cf, 0.6],
    fog: [0xf3e6dd, 0.6],
    fogNear: 0.55,
    fogFar: 0.7,
    cloudCover: (c) => c * 0.7,
    exposure: 0.96,
  },
  golden: {
    sunElevation: 9,
    sunTurn: 60,
    sun: [0xffa24d, 0.95],
    skyTop: [0x4a6fb0, 0.45],
    skyHorizon: [0xffb870, 0.85],
    fog: [0xf5b983, 0.8],
    // Fewer clouds: the warm sky must show through.
    cloudCover: (c) => c * 0.6,
    exposure: 1.04,
  },
  overcast: {
    sun: [0xdfe3e8, 0.8],
    skyTop: [0x8f9aa6, 0.75],
    skyHorizon: [0xc9d0d6, 0.75],
    fog: [0xc4ccd3, 0.75],
    fogFar: 0.8,
    cloudCover: () => 0.92,
    exposure: 0.9,
  },
  dusk: {
    sunElevation: 4,
    sunTurn: 75,
    sun: [0xff8a5c, 0.9],
    skyTop: [0x2b3566, 0.65],
    skyHorizon: [0xf2a07a, 0.75],
    fog: [0xa98aa0, 0.65],
    cloudCover: (c) => Math.min(0.7, c + 0.1),
    exposure: 0.82,
  },
};

/** The route with its theme relit for `ambiance` (the route itself is not modified). */
export function withAmbiance(map: RouteMap, ambiance: Ambiance): RouteMap {
  return ambiance === 'day' ? map : { ...map, theme: relight(map.theme, LOOKS[ambiance]) };
}

function relight(theme: MapTheme, look: Look): MapTheme {
  const blend = (base: number, to?: [number, number]) => (to ? mixHex(base, to[0], to[1]) : base);
  return {
    ...theme,
    sun: blend(theme.sun, look.sun),
    skyTop: blend(theme.skyTop, look.skyTop),
    skyHorizon: blend(theme.skyHorizon, look.skyHorizon),
    fog: blend(theme.fog, look.fog),
    fogNear: theme.fogNear * (look.fogNear ?? 1),
    fogFar: theme.fogFar * (look.fogFar ?? 1),
    sunElevation: look.sunElevation ?? theme.sunElevation,
    sunAzimuth: (theme.sunAzimuth ?? 135) + (look.sunTurn ?? 0),
    cloudCover: look.cloudCover ? look.cloudCover(theme.cloudCover ?? 0.4) : theme.cloudCover,
    exposure: (theme.exposure ?? 1) * (look.exposure ?? 1),
  };
}

/** Linear blend of two 0xRRGGBB colours. */
export function mixHex(a: number, b: number, t: number): number {
  const channel = (shift: number) => {
    const from = (a >> shift) & 0xff;
    const to = (b >> shift) & 0xff;
    return Math.round(from + (to - from) * t) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}
