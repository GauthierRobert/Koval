import type { GameAudio } from './audio/game-audio';
import { HudMode, loadPreferences, savePreferences } from './game-preferences';
import { Ambiance, AmbiancePreference, resolveAmbiance } from './maps/ambiance';
import type { MapId } from './maps/map-types';
import {
  frameRateFor,
  FrameRatePreference,
  QualityLevel,
  QualityPreference,
} from './sketch/sketch-quality';
import type { SketchScene } from './sketch/sketch-scene';
import { CAMERA_MODES } from './sketch/sketch-world';

/** Frames a second while the workout is paused: the world stands still, spare the battery. */
const PAUSED_FPS = 10;

/**
 * The game's settings as the rider changes them: each one is remembered for the next rides
 * and applied to the running picture and sound.
 */
export class GameSettings {
  readonly prefs = loadPreferences();
  /** Set by the battery watcher: `auto` frame rate halves on battery. */
  onBattery = false;

  /** `rebuild` redraws the scene from scratch (another quality tier needs it). */
  constructor(
    private readonly view: SketchScene,
    private readonly audio: GameAudio,
    private readonly rebuild: () => void,
  ) {
    audio.muted = this.prefs.muted;
  }

  /** This ride's light (time of day, weather). */
  get ambiance(): Ambiance {
    return resolveAmbiance(this.prefs.ambiance, this.prefs.rides);
  }

  maxFps(paused: boolean): number {
    return paused ? PAUSED_FPS : frameRateFor(this.prefs.frameRate, this.onBattery);
  }

  /** A ride starts on `id`: it becomes the route the game opens on. */
  startRide(id: MapId): void {
    this.prefs.mapId = id;
    this.prefs.rodeBefore = true;
    this.prefs.rides++;
    this.save();
  }

  cycleCamera(): void {
    const at = CAMERA_MODES.indexOf(this.prefs.camera);
    this.prefs.camera = CAMERA_MODES[(at + 1) % CAMERA_MODES.length];
    this.view.update({ camera: this.prefs.camera });
    this.save();
  }

  toggleSound(): void {
    this.prefs.muted = !this.prefs.muted;
    this.audio.muted = this.prefs.muted;
    this.save();
  }

  setQuality(pref: QualityPreference): void {
    this.prefs.quality = pref;
    // Choosing Auto again gives the device a fresh chance at its detected tier.
    delete this.prefs.autoLevel;
    delete this.prefs.autoLevelAt;
    this.save();
    this.rebuild();
  }

  /** The device struggled: remember the tier for the next rides on it. */
  rememberTier(level: QualityLevel): void {
    this.prefs.autoLevel = level;
    this.prefs.autoLevelAt = Date.now();
    this.save();
  }

  setHud(mode: HudMode): void {
    this.prefs.hud = mode;
    this.save();
  }

  setFrameRate(rate: FrameRatePreference): void {
    this.prefs.frameRate = rate;
    this.save();
  }

  /** Relights the world in place: the ride goes on under another sky. */
  setAmbiance(ambiance: AmbiancePreference): void {
    this.prefs.ambiance = ambiance;
    this.save();
    this.view.update({ ambiance: this.ambiance });
  }

  private save(): void {
    savePreferences(this.prefs);
  }
}
