import { loadPreferences } from '../game-preferences';
import { MapId } from '../maps/map-types';
import { findMap } from '../maps/route-catalog';
import { supportsWebGL2 } from './quality';
import { loadSceneModule } from './scene-host';

/**
 * Gets the 3D ride ready before it is opened: downloads the Three.js chunk, then draws
 * the route's procedural textures one per idle moment, so starting the ride only has to
 * build geometry and compile shaders. Safe to call often: every step runs once per map.
 */
const warmed = new Set<MapId>();
let webgl2: boolean | undefined;

export function prefetchGrandmaScene(mapId: MapId = loadPreferences().mapId): void {
  if (warmed.has(mapId)) return;
  warmed.add(mapId);
  whenIdle(() => {
    webgl2 ??= supportsWebGL2();
    if (!webgl2) return;
    loadSceneModule().then(
      (module) => runWhenIdle(module.prewarmJobs(findMap(mapId).theme)),
      // Offline or a failed deploy chunk: the ride downloads it (and reports) when started.
      () => warmed.delete(mapId),
    );
  });
}

function runWhenIdle(jobs: (() => void)[]): void {
  const job = jobs.shift();
  if (!job) return;
  whenIdle(() => {
    job();
    runWhenIdle(jobs);
  });
}

function whenIdle(task: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(task, { timeout: 4000 });
  else setTimeout(task, 200);
}
