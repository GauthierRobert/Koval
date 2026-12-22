import type { Ambience, Soundscape } from './audio/ambience';
import type { GameAudio } from './audio/game-audio';
import { HudMode, loadPreferences, savePreferences } from './game-preferences';
import { Ambiance, AmbiancePreference, resolveAmbiance } from './maps/ambiance';
import type { RouteStart } from './maps/world/world-starts';
import {
  frameRateFor,
  FrameRatePreference,
  isMobile,
  QualityLevel,
  QualityPreference,
} from './sketch/sketch-quality';
import type { OutfitId } from './engine/outfits';
import type { RidePicture } from './ride3d/ride-picture';
import type { SceneOptions } from './sketch/sketch-scene';
import { SEASONS, Season, seasonOf } from './sketch/sketch-seasons';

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
  /** `auto` frame rate is 30 on a phone. */
  private readonly mobile = isMobile();
  /** `?perf=1` in the address shows how the picture is drawn (see `PerfReport`). */
  private readonly perf = new URLSearchParams(location.search).get('perf') === '1';
  /**
   * The season's colours follow the calendar; `?season=autumn` (or spring, summer) in the
   * address shows another, to see it without waiting.
   */
  readonly season: Season = seasonFrom(new URLSearchParams(location.search).get('season'));

  /** `rebuild` redraws the scene from scratch (another quality tier needs it). */
  constructor(
    private readonly view: RidePicture,
    private readonly audio: GameAudio,
    private readonly ambience: Ambience,
    private readonly rebuild: () => void,
  ) {
    audio.muted = this.prefs.muted;
    ambience.muted = this.prefs.muted;
    ambience.soundscape = this.prefs.soundscape;
  }

  /** This ride's light (time of day, weather). */
  get ambiance(): Ambiance {
    return resolveAmbiance(this.prefs.ambiance, this.prefs.rides);
  }

  maxFps(paused: boolean): number {
    return paused ? PAUSED_FPS : frameRateFor(this.prefs.frameRate, this.onBattery, this.mobile);
  }

  /** What the picture is started with: the rider's settings, and what grandma wears. */
  sceneOptions(outfits: readonly OutfitId[]): SceneOptions {
    return {
      quality: this.prefs.quality,
      autoCeiling: this.prefs.autoLevel,
      autoPace: this.prefs.autoPaceMs,
      ambiance: this.ambiance,
      season: this.season,
      maxFps: this.maxFps(false),
      outfits,
      perf: this.perf,
    };
  }

  /** A ride starts at `start`: it becomes where the game opens. */
  startRide(start: RouteStart): void {
    this.prefs.start = { ...start };
    this.prefs.rodeBefore = true;
    this.prefs.rides++;
    this.save();
  }

  toggleSound(): void {
    this.prefs.muted = !this.prefs.muted;
    this.audio.muted = this.prefs.muted;
    this.ambience.muted = this.prefs.muted;
    this.save();
  }

  setSoundscape(soundscape: Soundscape): void {
    this.prefs.soundscape = soundscape;
    this.ambience.soundscape = soundscape;
    this.save();
  }

  setQuality(pref: QualityPreference): void {
    this.prefs.quality = pref;
    // Choosing Auto again gives the device a fresh chance at its detected tier.
    delete this.prefs.autoLevel;
    delete this.prefs.autoLevelAt;
    delete this.prefs.autoPaceMs;
    this.save();
    this.rebuild();
  }

  /**
   * The device struggled: remember the tier for the next rides on it. With `paceMs`, it was
   * the screen that set the pace, and the tier is the one the picture went back to.
   */
  rememberTier(level: QualityLevel, paceMs?: number): void {
    this.prefs.autoLevel = level;
    this.prefs.autoLevelAt = Date.now();
    if (paceMs) this.prefs.autoPaceMs = Math.round(paceMs * 10) / 10;
    else delete this.prefs.autoPaceMs;
    this.save();
  }

  setHud(mode: HudMode): void {
    this.prefs.hud = mode;
    this.save();
  }

  setFocus(on: boolean): void {
    this.prefs.focus = on;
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

function seasonFrom(asked: string | null): Season {
  return SEASONS.includes(asked as Season) ? (asked as Season) : seasonOf(new Date());
}
