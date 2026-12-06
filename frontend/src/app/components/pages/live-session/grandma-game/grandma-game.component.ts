import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostBinding,
  HostListener,
  inject,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../../../services/auth.service';
import { GameAudio } from './audio/game-audio';
import {
  loadCookieTotal,
  newlyUnlocked,
  nextOutfit,
  OutfitId,
  saveCookieTotal,
  unlockedOutfits,
} from './engine/cookie-jar';
import { GameNarrator } from './engine/game-narrator';
import { GameSession, HudSnapshot, SessionTick } from './engine/game-session';
import { loadPreferences, savePreferences } from './game-preferences';
import { MapId, RouteMap } from './maps/map-types';
import { findMap, ROUTE_MAPS } from './maps/route-catalog';
import { CAMERA_MODES } from './scene/camera-modes';
import { QualityLevel, QualityPreference } from './scene/quality';
import { SceneHost } from './scene/scene-host';
import { ElevationProfileComponent } from './ui/elevation-profile/elevation-profile.component';
import { GameHudComponent } from './ui/game-hud/game-hud.component';
import { GameMenuComponent } from './ui/game-menu/game-menu.component';
import * as geo from './ui/map-geometry';
import { MapModeComponent } from './ui/map-mode/map-mode.component';
import { MiniMapComponent } from './ui/mini-map/mini-map.component';
import { RoutePickerComponent } from './ui/route-picker/route-picker.component';
import { WorkoutStripComponent } from './ui/workout-strip/workout-strip.component';

type Phase = 'picking' | 'loading' | 'racing';
const HUD_INTERVAL_S = 0.1;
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
    TranslatePipe,
    RoutePickerComponent,
    GameHudComponent,
    GameMenuComponent,
    MiniMapComponent,
    MapModeComponent,
    ElevationProfileComponent,
    WorkoutStripComponent,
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
  @Input() blockLabel = '';
  @Input() blockRemainingSeconds = 0;
  @Input() nextBlockLabel = '';
  @Output() gameEnded = new EventEmitter<void>();

  @ViewChild('stage') private stageRef?: ElementRef<HTMLDivElement>;
  @ViewChild('bubble') private bubbleRef?: ElementRef<HTMLDivElement>;
  @HostBinding('class.immersive') immersive = false;

  private readonly ngZone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly auth = inject(AuthService);

  readonly prefs = loadPreferences();
  readonly routes: geo.RouteSummary[] = ROUTE_MAPS.map(geo.summarize);
  phase: Phase = 'picking';
  map: RouteMap = findMap(this.prefs.mapId);
  hud: HudSnapshot | null = null;
  miniMap: geo.MiniMapGeometry | null = null;
  profile: geo.ProfileGeometry | null = null;
  riderPoint: geo.Point | null = null;
  grandmaPoint: geo.Point | null = null;
  heading = 0;
  readonly narrator = new GameNarrator();
  readonly view = new SceneHost(() => this.cdr.markForCheck());
  /** Lifetime cookies (all rides), and the outfits they unlocked for grandma. */
  jarTotal = loadCookieTotal();
  outfits: OutfitId[] = unlockedOutfits(this.jarTotal);

  private session?: GameSession;
  private readonly audio = new GameAudio();
  private animationId?: number;
  private lastFrame = 0;
  private hudTimer = 0;
  private destroyed = false;
  private wasBoosting = false;
  private sinceRender = 0;

  constructor() {
    this.audio.muted = this.prefs.muted;
  }

  /** Riders who already picked a route go straight back on it; first-timers choose one. */
  ngOnInit(): void {
    if (this.prefs.rodeBefore) void this.startRide(this.prefs.mapId);
  }

  ngOnChanges(changes: SimpleChanges): void {
    const block = changes['blockIndex'];
    if (block && !block.firstChange && this.session)
      this.narrator.newInterval(this.session.race.rideSeconds);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopRide();
    this.view.dispose();
    this.audio.dispose();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.immersive) this.toggleImmersive();
  }

  selectRoute(id: MapId): void {
    this.prefs.mapId = id;
    savePreferences(this.prefs);
  }

  async startRide(id: MapId): Promise<void> {
    this.prefs.rodeBefore = true;
    this.selectRoute(id);
    this.stopRide();
    this.map = findMap(id);
    this.phase = 'loading';
    this.cdr.markForCheck();
    // Let the loading screen paint before the (synchronous) world build.
    await new Promise((resolve) => setTimeout(resolve, 30));
    if (this.destroyed) return;
    this.session = new GameSession(this.map, this.auth.currentUser?.weightKg);
    this.miniMap = geo.miniMapGeometry(this.map, this.session.track);
    this.profile = geo.profileGeometry(this.map, this.session.track);
    this.narrator.welcome(0);
    this.phase = 'racing';
    this.cdr.detectChanges();
    await this.buildScene();
    this.refreshHud();
    this.ngZone.runOutsideAngular(() => {
      this.lastFrame = performance.now();
      this.animationId = requestAnimationFrame(this.loop);
    });
  }

  openPicker(): void {
    this.stopRide();
    this.phase = 'picking';
  }

  closeGame(): void {
    this.gameEnded.emit();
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
    savePreferences(this.prefs);
    if (this.phase === 'racing') await this.buildScene();
  }

  toggleImmersive(): void {
    this.immersive = !this.immersive;
    this.cdr.markForCheck();
  }

  retry3d(): void {
    this.view.retry();
    void this.buildScene();
  }

  /** The device struggled: rebuild a tier lower and remember it for the next ride. */
  private lowerQuality(level: QualityLevel): void {
    this.prefs.autoLevel = level;
    savePreferences(this.prefs);
    void this.buildScene(level);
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
      this.outfits,
    );
  }

  private stopRide(): void {
    if (this.animationId) cancelAnimationFrame(this.animationId);
    this.animationId = undefined;
    this.view.teardown();
    this.session = undefined;
  }

  private loop = (now: number): void => {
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
    this.react(tick, session);
    // Paused: the world stands still, so a few frames a second spare the laptop's battery.
    this.sinceRender += elapsed;
    if (!this.paused || this.sinceRender >= PAUSED_FRAME_S) {
      // Animation and camera follow the same real time as the ride, or the camera would
      // fall behind the riders on a machine drawing only a few frames a second.
      const lower = this.view.render(
        Math.min(MAX_RENDER_STEP_S, this.sinceRender),
        {
          ...tick,
          cadence: this.cadence,
          effort: this.targetPower > 0 ? this.currentPower / this.targetPower : 1,
        },
        this.prefs.quality,
        !this.paused,
      );
      this.sinceRender = 0;
      if (lower) this.ngZone.run(() => this.lowerQuality(lower));
    }
    this.positionBubble();
    this.hudTimer += elapsed;
    if (this.hudTimer >= HUD_INTERVAL_S) {
      this.hudTimer = 0;
      this.refreshHud();
    }
    this.animationId = requestAnimationFrame(this.loop);
  };

  /** Sounds, quotes and toasts for what just happened in the race. */
  private react(tick: SessionTick, session: GameSession): void {
    const t = tick.race.rideSeconds;
    this.playGames(tick, t);
    if (tick.race.justRegrouped) {
      this.audio.bell();
      this.narrator.regrouped(t);
    }
    if (tick.race.justFinishedLap) {
      this.audio.lap();
      this.narrator.lapDone(t, !this.map.loop);
    }
    tick.startedEvents.forEach((e) => {
      this.audio.event(e.kind);
      this.narrator.eventStarted(e, t);
    });
    const boosting = tick.race.rocket > 0;
    if (boosting && !this.wasBoosting) this.audio.rocket();
    this.wasBoosting = boosting;
    this.narrator.update(t, tick.race.mood, session.track.gradientAt(tick.race.riderDist));
  }

  /** Grandma's attacks and the cookies: sounds, quotes, the jar and unlocked outfits. */
  private playGames(tick: SessionTick, t: number): void {
    const play = tick.play;
    if (play.attackStarted) {
      this.audio.attack();
      this.narrator.attackStarted(t);
    }
    if (play.attackCaught) {
      this.audio.fanfare();
      this.narrator.attackCaught(t);
    }
    if (play.attackEscaped) this.narrator.attackEscaped(t);
    if (play.cookiesSnatched > 0) this.narrator.cookieSnatched(t);
    if (play.cookiesCollected > 0) {
      if (!play.attackCaught) this.audio.cookie();
      const before = this.jarTotal;
      this.jarTotal += play.cookiesCollected;
      saveCookieTotal(this.jarTotal);
      const unlocked = newlyUnlocked(before, this.jarTotal);
      if (unlocked.length) {
        this.outfits = unlockedOutfits(this.jarTotal);
        this.view.setOutfits(this.outfits);
        const last = unlocked[unlocked.length - 1];
        this.audio.fanfare();
        this.narrator.outfitUnlocked(last.icon, outfitToastKey(last.id), t);
      }
    }
  }

  /** Cookies still needed for grandma's next outfit (null when she has them all). */
  get cookiesToNextOutfit(): number | null {
    const next = nextOutfit(this.jarTotal);
    return next ? next.cookies - this.jarTotal : null;
  }

  private refreshHud(): void {
    const session = this.session;
    if (!session || this.destroyed) return;
    this.hud = session.snapshot();
    const r = session.track.sample(session.race.riderDist);
    const g = session.track.sample(session.race.grandmaDist);
    this.riderPoint = this.miniMap?.project(r.x, r.y) ?? null;
    this.grandmaPoint = this.miniMap?.project(g.x, g.y) ?? null;
    this.heading = r.heading;
    this.cdr.detectChanges();
  }

  /** Moved by direct style writes every frame: no change detection needed. */
  private positionBubble(): void {
    const el = this.bubbleRef?.nativeElement;
    if (!el) return;
    const p = this.view.grandmaHeadOnScreen();
    if (!p) {
      el.style.visibility = 'hidden';
      return;
    }
    el.style.visibility = 'visible';
    el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, calc(-100% - 8px))`;
  }
}

function outfitToastKey(id: OutfitId): string {
  return 'GRANDMA_GAME.TOAST_OUTFIT_' + id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();
}
