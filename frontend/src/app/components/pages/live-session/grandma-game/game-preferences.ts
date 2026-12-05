import { MapId } from './maps/map-types';
import { ROUTE_MAPS } from './maps/route-catalog';
import type { QualityPreference } from './scene/quality';
import type { CameraMode } from './scene/camera-modes';

/** Game settings remembered between sessions (localStorage, failures ignored). */
export interface GamePreferences {
  mapId: MapId;
  quality: QualityPreference;
  camera: CameraMode;
  muted: boolean;
  /** Set once a route has been ridden: the game then starts on it without the picker. */
  rodeBefore: boolean;
}

const KEY = 'koval.grandmaGame.prefs';
const DEFAULTS: GamePreferences = {
  mapId: 'polder',
  quality: 'auto',
  camera: 'chase',
  muted: false,
  rodeBefore: false,
};

export function loadPreferences(): GamePreferences {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<GamePreferences>;
    const prefs = { ...DEFAULTS, ...raw };
    if (!ROUTE_MAPS.some((m) => m.id === prefs.mapId)) prefs.mapId = DEFAULTS.mapId;
    return prefs;
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePreferences(prefs: GamePreferences): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Private mode or storage full: settings just won't persist.
  }
}
