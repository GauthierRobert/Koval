import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  ElementRef,
  EventEmitter,
  HostListener,
  HostBinding,
  inject,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  signal,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { formatTimeMS } from '../../../shared/format/format.utils';
import { IconComponent } from '../../../shared/icon/icon.component';
import { AuthService } from '../../../../services/auth.service';
import { GameAudio } from './audio/game-audio';
import { GameNarrator } from './engine/game-narrator';
import { localQuoteMemory } from './engine/grandma-quotes';
import { GameSession, HudSnapshot } from './engine/game-session';
import { localRecordStore } from './engine/ride-records';
import { HudMode, loadPreferences, savePreferences } from './game-preferences';
import { AmbiancePreference, resolveAmbiance, withAmbiance } from './maps/ambiance';
import { MapId, RouteMap } from './maps/map-types';
import { RideNarration } from './ride-narration';
import { badgeKey, RideOutcome, RideProgress } from './ride-progress';
import { findMap } from './maps/route-catalog';
import { CAMERA_MODES } from './scene/camera-modes';
import { FramePacer } from './scene/frame-pacer';
import { watchBattery } from './scene/power-source';
import type { SceneFrame } from './scene/grandma-scene';
import {
  frameRateFor,
  FrameRatePreference,
  QualityLevel,
  QualityPreference,
} from './scene/quality';
import { SceneHost } from './scene/scene-host';
import { ElevationProfileComponent } from './ui/elevation-profile/elevation-profile.component';
import { GameHudComponent } from './ui/game-hud/game-hud.component';
import { GameMenuComponent } from './ui/game-menu/game-menu.component';
import { LoadingScreenComponent, TIP_COUNT } from './ui/loading-screen/loading-screen.component';
import * as geo from './ui/map-geometry';
import { MapModeComponent } from './ui/map-mode/map-mode.component';
import { MiniMapComponent } from './ui/mini-map/mini-map.component';
import { composePhoto, downloadCanvas } from './ui/photo';
import { SpeechBubblePlacer } from './ui/speech-bubble';

type Phase = 'loading' | 'racing';
/** The overlay is refreshed five times a second: numbers do not read any faster. */
const HUD_INTERVAL_S = 0.2;
/** Frame rate while the game is hidden behind the data view: only the ride advances. */
const HIDDEN_FPS = 10;
/** The ride's recap is handed to the host this often (and shown when the ride ends). */
const RECAP_INTERVAL_S = 5;
/** The ghost is saved every n-th recap (once a minute): a closed tab never says goodbye. */
const GHOST_SAVE_EVERY = 12;
/** Longest gap between two frames that still counts as riding time. */
const MAX_FRAME_GAP_S = 1;
/** Longest animation step per frame (camera smoothing stays stable). */
const MAX_RENDER_STEP_S = 0.5;
/** Frame interval while the workout is paused. */
const PAUSED_FRAME_S = 0.2;
/**
 * "Ride with grandma": a 3D ride on hardcoded routes, driven by the home-trainer's live power.
 * Grandma is a riding companion: she stays beside you while you hold the workout target,
 * rolls ahead and waits when you fade, and lights her rockets to follow you when you overdo it.
 */
@Component({
  selector: 'app-grandma-game',
  standalone: true,
  imports: [
    IconComponent,
    TranslatePipe,
    GameHudComponent,
    GameMenuComponent,
    MiniMapComponent,
    MapModeComponent,
    ElevationProfileComponent,
    LoadingScreenComponent,
  ],
  templateUrl: './grandma-game.component.html',
  styleUrl: './grandma-game.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GrandmaGameComponent implements OnInit, OnChanges, OnDestroy {
  @Input() targetPower = 0;
  @Input() currentPower = 0;
  @Input() cadence = 0;
  @Input() heartRate = 0;
  @Input() paused = false;
  @Input() blockIndex = 0;
  /** Route to ride; changing it rebuilds the world from the start line. */
  @Input() mapId: MapId = loadPreferences().mapId;
  /**
   * False while another view is shown: the ride keeps going in the background (no jump
   * back to the start line when the rider comes back) but nothing is drawn.
   */
  @Input() active = true;
  /** False before the workout has started: the world waits behind the start menu. */
  @Input() started = true;
  /** Road gradient under the rider, in % (0.5 steps), for SIM mode on the trainer. */
  @Output() gradeChange = new EventEmitter<number>();
  /** True once the world is built (3D, or the 2D map when 3D is impossible): rideable. */
  @Output() readyChange = new EventEmitter<boolean>();
  /** The ride so far in a few numbers, refreshed every few seconds, for the end summary. */
  @Output() recapChange = new EventEmitter<RideOutcome>();

  @ViewChild('stage') private stageRef?: ElementRef<HTMLDivElement>;
  @ViewChild('bubble') private bubbleRef?: ElementRef<HTMLDivElement>;
  @HostBinding('class.hidden') get hidden(): boolean {
    return !this.active;
  }

  private readonly ngZone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);

  readonly prefs = loadPreferences();
  readonly phase = signal<Phase>('loading');
  map: RouteMap = findMap(this.prefs.mapId);
  readonly hud = signal<HudSnapshot | null>(null);
  readonly miniMap = signal<geo.MiniMapGeometry | null>(null);
  readonly profile = signal<geo.ProfileGeometry | null>(null);
  readonly riderPoint = signal<geo.Point | null>(null);
  readonly grandmaPoint = signal<geo.Point | null>(null);
  readonly ghostPoint = signal<geo.Point | null>(null);
  readonly heading = signal(0);
  /** Read by the template; its quote/toast refresh with the HUD (every HUD_INTERVAL_S). */
  readonly narrator = new GameNarrator(Math.random, localQuoteMemory());
  // The template reads the scene host's own fields (loading, show3d, quality): it reports
  // their changes through this callback, so the view is marked by hand.
  readonly view = new SceneHost(
    () => {
      this.cdr.markForCheck();
      this.emitReady();
    },
    (level, scale) => {
      this.prefs.autoScale = { level, scale, at: Date.now() };
      savePreferences(this.prefs);
    },
  );
  /** The cookie jar, grandma's outfits and the career: what outlives the ride. */
  readonly progress = new RideProgress();
  readonly cookiesToNextOutfit = computed(() => this.progress.cookiesToNextOutfit);
  /** The tip on the loading screen: another one each ride. */
  readonly tip = signal(1);
  /** Set for a blink when a photo is taken. */
  readonly flash = signal(false);
  readonly browserFullscreen = signal(!!document.fullscreenElement);

  private session?: GameSession;
  private readonly audio = new GameAudio();
  private readonly records = localRecordStore();
  private readonly narration = new RideNarration(this.narrator, this.audio, (count) => {
    const unlocked = this.progress.bank(count);
    if (unlocked.length) this.view.setOutfits(this.progress.outfits);
    return unlocked;
  });
  private recapTimer = 0;
  private recaps = 0;
  private animationId?: number;
  private lastFrame = 0;
  private hudTimer = 0;
  private destroyed = false;
  private sinceRender = 0;
  private lastGrade = Number.NaN;
  private ready = false;
  private readonly pacer = new FramePacer();
  private onBattery = false;
  private readonly stopBatteryWatch = watchBattery((onBattery) => (this.onBattery = onBattery));
  /** Reused every frame: nothing is allocated for the renderer while riding. */
  private readonly frame = {} as SceneFrame;
  private readonly bubble = new SpeechBubblePlacer();

  constructor() {
    this.audio.muted = this.prefs.muted;
  }

  ngOnInit(): void {
    void this.startRide(this.mapId);
  }

  ngOnChanges(changes: SimpleChanges): void {
    const block = changes['blockIndex'];
    if (block && !block.firstChange && this.session)
      this.narrator.newInterval(this.session.race.rideSeconds);
    const map = changes['mapId'];
    if (map && !map.firstChange && map.currentValue !== this.map.id)
      void this.startRide(map.currentValue);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopRide();
    this.view.dispose();
    this.audio.dispose();
    this.stopBatteryWatch();
    this.bubble.dispose();
    if (this.ready) this.readyChange.emit(false);
  }

  /** Emitted on change only; `phase` and `view.loading` together say the ride is ready. */
  private emitReady(): void {
    const ready = !this.destroyed && this.phase() === 'racing' && this.view.loading === null;
    if (ready === this.ready) return;
    this.ready = ready;
    this.readyChange.emit(ready);
  }

  async startRide(id: MapId): Promise<void> {
    this.prefs.mapId = id;
    this.prefs.rodeBefore = true;
    savePreferences(this.prefs);
    this.stopRide();
    this.prefs.rides++;
    savePreferences(this.prefs);
    this.map = this.litMap(id);
    this.progress.startRide(resolveAmbiance(this.prefs.ambiance, this.prefs.rides));
    this.tip.set(1 + (this.prefs.rides % TIP_COUNT));
    this.phase.set('loading');
    this.emitReady();
    // Let the loading screen paint before the (synchronous) world build.
    await new Promise((resolve) => setTimeout(resolve, 30));
    if (this.destroyed) return;
    const session = new GameSession(this.map, this.auth.currentUser?.weightKg, this.records);
    this.session = session;
    this.view.ghost = session.hasGhost;
    this.miniMap.set(geo.miniMapGeometry(this.map, this.session.track));
    this.profile.set(geo.profileGeometry(this.map, this.session.track, session.climbs));
    this.narrator.welcome(0);
    const challenge = this.progress.openChallenge;
    if (challenge)
      this.narrator.notice(
        challenge.icon,
        'GRANDMA_GAME.TOAST_CHALLENGE_TODAY',
        0,
        'GRANDMA_GAME.CHALLENGE_' + challenge.key,
      );
    this.phase.set('racing');
    // Synchronous render: buildScene needs the #stage element of the racing view.
    this.cdr.detectChanges();
    await this.buildScene();
    this.refreshHud();
    // Left or restarted while the world was building: that ride's loop must not start.
    if (this.destroyed || this.session !== session) return;
    // Without 3D the scene host never reports: the 2D map is ready right away.
    this.emitReady();
    this.ngZone.runOutsideAngular(() => {
      this.lastFrame = performance.now();
      this.animationId = requestAnimationFrame(this.loop);
    });
  }

  cycleCamera(): void {
    const next = CAMERA_MODES[(CAMERA_MODES.indexOf(this.prefs.camera) + 1) % CAMERA_MODES.length];
    this.prefs.camera = next;
    this.view.setCamera(next);
    savePreferences(this.prefs);
  }

  toggleSound(): void {
    this.prefs.muted = !this.prefs.muted;
    this.audio.muted = this.prefs.muted;
    savePreferences(this.prefs);
  }

  async setQuality(pref: QualityPreference): Promise<void> {
    this.prefs.quality = pref;
    // Choosing Auto again gives the device a fresh chance at its detected tier.
    delete this.prefs.autoLevel;
    delete this.prefs.autoLevelAt;
    delete this.prefs.autoScale;
    savePreferences(this.prefs);
    if (this.phase() === 'racing') await this.buildScene();
  }

  setHud(mode: HudMode): void {
    this.prefs.hud = mode;
    savePreferences(this.prefs);
  }

  /** Saves the view on screen as a picture, captioned with the route and the ride so far. */
  takePhoto(): void {
    const session = this.session;
    const frame = session && this.view.capture();
    if (!session || !frame) return;
    const hud = session.snapshot();
    const route = this.translate.instant(this.map.nameKey) as string;
    composePhoto(frame, {
      title: route,
      facts: [
        `${hud.distanceKm.toFixed(1)} km`,
        formatTimeMS(Math.floor(hud.rideSeconds)),
        `${Math.round(hud.climbed)} m+`,
      ],
      credit: 'Koval',
    });
    downloadCanvas(frame, `koval-${this.map.id}-${new Date().toISOString().slice(0, 10)}.png`);
    this.audio.bell();
    this.narrator.notice('camera', 'GRANDMA_GAME.TOAST_PHOTO', session.race.rideSeconds);
    this.flash.set(true);
    setTimeout(() => this.flash.set(false), 250);
  }

  setFrameRate(rate: FrameRatePreference): void {
    this.prefs.frameRate = rate;
    savePreferences(this.prefs);
  }

  /** Relights the world in place: the ride goes on, only the scene is rebuilt. */
  async setAmbiance(ambiance: AmbiancePreference): Promise<void> {
    this.prefs.ambiance = ambiance;
    savePreferences(this.prefs);
    this.map = this.litMap(this.map.id);
    if (this.phase() === 'racing') await this.buildScene();
  }

  /** The route under this ride's light (time of day, weather). */
  private litMap(id: MapId): RouteMap {
    return withAmbiance(findMap(id), resolveAmbiance(this.prefs.ambiance, this.prefs.rides));
  }

  /** Browser full screen on top of the in-page one (hides the browser chrome too). */
  toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.browserFullscreen.set(!!document.fullscreenElement);
  }

  retry3d(): void {
    this.view.retry();
    void this.buildScene();
  }

  /**
   * The device struggled: step the running scene down in place (no rebuild, no loading
   * screen) and remember the tier for the next rides on this device.
   */
  private lowerQuality(level: QualityLevel): void {
    this.prefs.autoLevel = level;
    this.prefs.autoLevelAt = Date.now();
    savePreferences(this.prefs);
    void this.view.degrade(level);
  }

  private async buildScene(level?: QualityLevel): Promise<void> {
    const stage = this.stageRef?.nativeElement;
    if (!stage || !this.session) return;
    await this.view.start(
      stage,
      this.map,
      this.session.track,
      this.prefs.quality,
      this.prefs.camera,
      level,
      this.prefs.autoLevel,
      this.progress.outfits,
      this.prefs.quality === 'auto' ? this.prefs.autoScale : undefined,
    );
  }

  private stopRide(): void {
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.animationId = undefined;
    this.view.teardown();
    // The ride becomes the ghost of the next ones when it beats the current ghost.
    this.session?.finish();
    if (this.session) this.record(this.session);
    this.session = undefined;
  }

  private loop = (now: number): void => {
    // A 144 Hz screen calls back 144 times a second: skip the refreshes over the frame cap.
    const maxFps = this.active ? frameRateFor(this.prefs.frameRate, this.onBattery) : HIDDEN_FPS;
    if (!this.pacer.due(now, maxFps)) {
      this.animationId = requestAnimationFrame(this.loop);
      return;
    }
    // Real elapsed time drives the ride (a slow machine must not ride slower); a long gap
    // (tab in the background, debugger) is capped so nobody teleports down the road.
    const elapsed = Math.min(MAX_FRAME_GAP_S, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    const session = this.session;
    if (!session) return;

    const tick = session.advance(elapsed, {
      powerW: this.currentPower,
      targetW: this.targetPower,
      paused: this.paused,
    });
    this.narration.react(tick, session, this.cadence);
    this.recapTimer += elapsed;
    if (this.recapTimer >= RECAP_INTERVAL_S) {
      this.recapTimer = 0;
      if (++this.recaps % GHOST_SAVE_EVERY === 0) session.finish();
      this.ngZone.run(() => this.record(session));
    }
    this.emitGrade(tick.race.riderDist, session);
    // Paused: the world stands still, so a few frames a second spare the laptop's battery.
    // Hidden behind the data view: the ride goes on, nothing is drawn.
    this.sinceRender += elapsed;
    if (!this.active) {
      this.sinceRender = 0;
    } else if (!this.paused || this.sinceRender >= PAUSED_FRAME_S) {
      // Animation and camera follow the same real time as the ride, or the camera would
      // fall behind the riders on a machine drawing only a few frames a second.
      const frame = this.frame;
      frame.race = tick.race;
      frame.events = tick.events;
      frame.surface = tick.surface;
      frame.cookies = tick.cookies;
      frame.ghostGap = tick.ghostGap;
      frame.cadence = this.cadence;
      frame.effort = this.targetPower > 0 ? this.currentPower / this.targetPower : 1;
      const lower = this.view.render(
        Math.min(MAX_RENDER_STEP_S, this.sinceRender),
        frame,
        this.prefs.quality,
        !this.paused,
      );
      this.sinceRender = 0;
      if (lower) this.ngZone.run(() => this.lowerQuality(lower));
    }
    if (this.active)
      this.bubble.place(this.bubbleRef?.nativeElement, this.view.grandmaHeadOnScreen());
    this.hudTimer += elapsed;
    if (this.hudTimer >= HUD_INTERVAL_S) {
      this.hudTimer = 0;
      this.refreshHud();
    }
    this.animationId = requestAnimationFrame(this.loop);
  };

  /** Rounded to 0.5 % and sent only on change: the trainer is not flooded with commands. */
  private emitGrade(distance: number, session: GameSession): void {
    const grade = Math.round(session.track.gradientAt(distance) * 200) / 2;
    if (grade === this.lastGrade) return;
    this.lastGrade = grade;
    this.ngZone.run(() => this.gradeChange.emit(grade));
  }

  /** Adds the ride so far to the career, announces new badges and tells the host. */
  private record(session: GameSession): void {
    const { outcome, won, challengeWon } = this.progress.record(session.recap());
    const now = session.race.rideSeconds;
    if (challengeWon) {
      this.audio.fanfare();
      this.narrator.notice('cookie', 'GRANDMA_GAME.TOAST_CHALLENGE_DONE', now);
    }
    if (won.length) {
      const badge = won[won.length - 1];
      this.audio.fanfare();
      this.narrator.badgeWon(badge.icon, `GRANDMA_GAME.BADGE_${badgeKey(badge.id)}_NAME`, now);
    }
    this.recapChange.emit(outcome);
  }

  private refreshHud(): void {
    const session = this.session;
    if (!session || this.destroyed) return;
    const hud = session.snapshot();
    this.hud.set(hud);
    const r = session.track.sample(session.race.riderDist);
    const g = session.track.sample(session.race.grandmaDist);
    const miniMap = this.miniMap();
    this.riderPoint.set(miniMap?.project(r.x, r.y) ?? null);
    this.grandmaPoint.set(miniMap?.project(g.x, g.y) ?? null);
    const ghost = hud.ghost && miniMap ? session.track.sample(hud.ghost.lapDistance) : null;
    this.ghostPoint.set(ghost && miniMap ? miniMap.project(ghost.x, ghost.y) : null);
    this.heading.set(r.heading);
  }
}
