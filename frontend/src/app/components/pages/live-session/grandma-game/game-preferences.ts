import { AMBIANCE_PREFERENCES, type AmbiancePreference } from './maps/ambiance';
import { MapId } from './maps/map-types';
import { ROUTE_MAPS } from './maps/route-catalog';
import type { FrameRatePreference, QualityLevel, QualityPreference } from './scene/quality';
import { CAMERA_MODES, type CameraMode } from './scene/camera-modes';

export const HUD_MODES = ['full', 'minimal'] as const;
export type HudMode = (typeof HUD_MODES)[number];

/** Game settings remembered between sessions (localStorage, failures ignored). */
export interface GamePreferences {
  mapId: MapId;
  quality: QualityPreference;
  camera: CameraMode;
  muted: boolean;
  /** Frame-rate cap (auto: 60, or 30 on battery). */
  frameRate: FrameRatePreference;
  /** Time of day and weather (auto: a different one ride after ride). */
  ambiance: AmbiancePreference;
  /** Overlay: everything, or only the power panel and the toasts (the road to yourself). */
  hud: HudMode;
  /** Rides started on this device: `auto` ambiance takes its turn from it. */
  rides: number;
  /** Set once a route has been ridden: the game then starts on it without the picker. */
  rodeBefore: boolean;
  /**
   * Tier the automatic quality settled on for this device after slow frames. The next
   * rides start there for a while (`AUTO_LEVEL_TTL_MS`), then the device gets a fresh
   * chance: a battery-saver ride or a busy machine must not keep it on low forever.
   * Cleared when the rider picks Auto again.
   */
  autoLevel?: QualityLevel;
  /** When `autoLevel` was set (epoch ms). Older preferences without it are dropped. */
  autoLevelAt?: number;
  /**
   * Resolution scale the automatic quality settled on, and on which tier: the next rides
   * start there instead of stuttering down to it again. Same lifetime as `autoLevel`.
   */
  autoScale?: { level: QualityLevel; scale: number; at: number };
}

const AUTO_LEVEL_TTL_MS = 7 * 24 * 3600 * 1000;

const KEY = 'koval.grandmaGame.prefs';
const DEFAULTS: GamePreferences = {
  mapId: 'polder',
  quality: 'auto',
  camera: 'chase',
  muted: false,
  frameRate: 'auto',
  ambiance: 'auto',
  hud: 'full',
  rides: 0,
  rodeBefore: false,
};

export function loadPreferences(): GamePreferences {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<GamePreferences>;
    const prefs = { ...DEFAULTS, ...raw };
    if (!ROUTE_MAPS.some((m) => m.id === prefs.mapId)) prefs.mapId = DEFAULTS.mapId;
    if (!['auto', 'low', 'medium', 'high'].includes(prefs.quality)) prefs.quality = 'auto';
    if (!CAMERA_MODES.includes(prefs.camera)) prefs.camera = DEFAULTS.camera;
    if (!['auto', 30, 60].includes(prefs.frameRate)) prefs.frameRate = DEFAULTS.frameRate;
    if (!AMBIANCE_PREFERENCES.includes(prefs.ambiance)) prefs.ambiance = DEFAULTS.ambiance;
    if (!HUD_MODES.includes(prefs.hud)) prefs.hud = DEFAULTS.hud;
    if (!Number.isInteger(prefs.rides) || prefs.rides < 0) prefs.rides = 0;
    const fresh =
      typeof prefs.autoLevelAt === 'number' && Date.now() - prefs.autoLevelAt < AUTO_LEVEL_TTL_MS;
    if (prefs.autoLevel && (!fresh || !['low', 'medium', 'high'].includes(prefs.autoLevel))) {
      delete prefs.autoLevel;
      delete prefs.autoLevelAt;
    }
    const scale = prefs.autoScale;
    if (
      scale &&
      !(
        typeof scale.scale === 'number' &&
        scale.scale > 0 &&
        scale.scale <= 1 &&
        ['low', 'medium', 'high'].includes(scale.level) &&
        Date.now() - scale.at < AUTO_LEVEL_TTL_MS
      )
    )
      delete prefs.autoScale;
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
