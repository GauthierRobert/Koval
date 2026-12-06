import { MapId } from './maps/map-types';
import { ROUTE_MAPS } from './maps/route-catalog';
import type { QualityLevel, QualityPreference } from './scene/quality';
import { CAMERA_MODES, type CameraMode } from './scene/camera-modes';

/** Game settings remembered between sessions (localStorage, failures ignored). */
export interface GamePreferences {
  mapId: MapId;
  quality: QualityPreference;
  camera: CameraMode;
  muted: boolean;
  /** Set once a route has been ridden: the game then starts on it without the picker. */
  rodeBefore: boolean;
  /**
   * Tier the automatic quality settled on for this device after slow frames. The next ride
   * starts there instead of rebuilding mid-ride. Cleared when the rider picks Auto again.
   */
  autoLevel?: QualityLevel;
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
    if (!['auto', 'low', 'medium', 'high'].includes(prefs.quality)) prefs.quality = 'auto';
    if (!CAMERA_MODES.includes(prefs.camera)) prefs.camera = DEFAULTS.camera;
    if (prefs.autoLevel && !['low', 'medium', 'high'].includes(prefs.autoLevel))
      delete prefs.autoLevel;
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
