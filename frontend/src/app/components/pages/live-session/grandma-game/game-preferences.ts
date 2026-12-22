import { AMBIANCE_PREFERENCES, type AmbiancePreference } from './maps/ambiance';
import {
  DEFAULT_START,
  RouteStart,
  sanitizeStart,
  startOfOldRoute,
} from './maps/world/world-starts';
import { SOUNDSCAPES, type Soundscape } from './audio/ambience';
import type { FrameRatePreference, QualityLevel, QualityPreference } from './sketch/sketch-quality';
import { readGameItem, writeGameItem } from './game-storage';

export const HUD_MODES = ['full', 'standard', 'minimal'] as const;
export type HudMode = (typeof HUD_MODES)[number];

/** Game settings remembered between sessions (localStorage, failures ignored). */
export interface GamePreferences {
  /** Where the ride starts in the world (the place, and the road to leave it by). */
  start: RouteStart;
  quality: QualityPreference;
  muted: boolean;
  /** Under the ride: nature and piano, nature alone, or neither. */
  soundscape: Soundscape;
  /** Frame-rate cap (auto: 60, or 30 on battery). */
  frameRate: FrameRatePreference;
  /** Time of day and weather (auto: a different one ride after ride). */
  ambiance: AmbiancePreference;
  /** Overlay: everything, the essentials, or only the power panel and the toasts. */
  hud: HudMode;
  /** During a hard block of a workout the overlay steps aside: the power panel alone, larger. */
  focus: boolean;
  /** Rides started on this device: `auto` ambiance takes its turn from it. */
  rides: number;
  /** Set once a ride has been ridden: the game then starts without the picker. */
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
   * Pace the screen handed frames out at (ms) when that, not the machine, held them back:
   * frames are judged against it, so a 30 Hz screen is not taken for a slow computer.
   */
  autoPaceMs?: number;
}

const AUTO_LEVEL_TTL_MS = 7 * 24 * 3600 * 1000;

const KEY = 'koval.grandmaGame.prefs';
const DEFAULTS: GamePreferences = {
  start: DEFAULT_START,
  quality: 'auto',
  muted: false,
  soundscape: 'all',
  frameRate: 'auto',
  ambiance: 'auto',
  hud: 'full',
  focus: true,
  rides: 0,
  rodeBefore: false,
};

export function loadPreferences(): GamePreferences {
  try {
    const raw = JSON.parse(readGameItem(KEY) ?? '{}') as Partial<GamePreferences>;
    const prefs = { ...DEFAULTS, ...raw };
    // Earlier versions remembered one of seven routes: start in its region.
    const old = (raw as { mapId?: unknown }).mapId;
    prefs.start = raw.start
      ? sanitizeStart(raw.start)
      : (startOfOldRoute(old) ?? { ...DEFAULT_START });
    delete (prefs as { mapId?: unknown }).mapId;
    if (!['auto', 'low', 'medium', 'high', 'ultra'].includes(prefs.quality)) prefs.quality = 'auto';
    if (!['auto', 30, 60].includes(prefs.frameRate)) prefs.frameRate = DEFAULTS.frameRate;
    if (!AMBIANCE_PREFERENCES.includes(prefs.ambiance)) prefs.ambiance = DEFAULTS.ambiance;
    if (!HUD_MODES.includes(prefs.hud)) prefs.hud = DEFAULTS.hud;
    if (!SOUNDSCAPES.includes(prefs.soundscape)) prefs.soundscape = DEFAULTS.soundscape;
    if (typeof prefs.focus !== 'boolean') prefs.focus = DEFAULTS.focus;
    if (!Number.isInteger(prefs.rides) || prefs.rides < 0) prefs.rides = 0;
    const fresh =
      typeof prefs.autoLevelAt === 'number' && Date.now() - prefs.autoLevelAt < AUTO_LEVEL_TTL_MS;
    if (
      prefs.autoLevel &&
      (!fresh || !['low', 'medium', 'high', 'ultra'].includes(prefs.autoLevel))
    ) {
      delete prefs.autoLevel;
      delete prefs.autoLevelAt;
    }
    const pace = prefs.autoPaceMs;
    if (!prefs.autoLevel || typeof pace !== 'number' || !(pace > 18 && pace < 250))
      delete prefs.autoPaceMs;
    // Written by an earlier version of the game: no longer used.
    delete (prefs as { autoScale?: unknown }).autoScale;
    return prefs;
  } catch {
    return { ...DEFAULTS };
  }
}

export function savePreferences(prefs: GamePreferences): void {
  writeGameItem(KEY, JSON.stringify(prefs));
}
