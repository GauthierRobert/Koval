import * as THREE from 'three';
import { EVENT_DEFS, EventKind } from '../engine/race-events';
import { RouteTrack } from '../engine/route-track';
import { MapTheme } from '../maps/map-types';
import { spawnEventActor } from './event-props';
import { leafTextures } from './leaf-cards';
import { textureWarmers } from './surface-textures';

/**
 * Helpers that move work out of the ride: WebGL compiles a shader the first time a
 * material is drawn, which freezes a frame for tens of milliseconds per new material.
 */

/** Hands the main thread back for a moment (the loading screen paints in between). */
export function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * One copy of every event prop (cows, rain, seagulls...), kept hidden for the whole ride.
 * `renderer.compile` also visits hidden objects, so their programs are ready, and stay
 * alive as long as these materials do: a prop spawned mid-ride gets an identical material
 * and reuses the compiled program instead of stalling a frame.
 */
export function warmEventActors(particleBudget: number, shadows: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = 'shader-warmup';
  group.visible = false;
  (Object.keys(EVENT_DEFS) as EventKind[]).forEach((kind, i) => {
    const actor = spawnEventActor(kind, 0, 0, particleBudget, (i + 1) * 7919);
    if (!actor) return;
    // Same flags as a live prop, or the compiled variant would not match.
    actor.root.traverse((o) => {
      if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent)
        o.castShadow = shadows;
    });
    group.add(actor.root);
  });
  return group;
}

/** Puts the camera behind the start line, looking down the road. */
export function placeAtStart(camera: THREE.PerspectiveCamera, track: RouteTrack): void {
  const s = track.sample(0);
  const ahead = track.sample(Math.min(track.length, 20));
  camera.position.set(s.x - Math.cos(s.heading) * 6, s.z + 2.2, -(s.y - Math.sin(s.heading) * 6));
  camera.lookAt(ahead.x, ahead.z + 1, -ahead.y);
  camera.updateMatrixWorld();
}

/** Texture drawing jobs a ride on this theme will need, for `prefetchGrandmaScene`. */
export function prewarmJobs(theme: MapTheme): (() => void)[] {
  return [...textureWarmers(theme), leafTextures];
}
