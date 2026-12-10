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
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';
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
import { localQuoteMemory } from './engine/grandma-quotes';
import { GameSession, HudSnapshot, SessionTick } from './engine/game-session';
import { loadPreferences, savePreferences } from './game-preferences';
import { MapId, RouteMap } from './maps/map-types';
import { findMap } from './maps/route-catalog';
import { CAMERA_MODES } from './scene/camera-modes';
import { QualityLevel, QualityPreference } from './scene/quality';
import { SceneHost } from './scene/scene-host';
import { ElevationProfileComponent } from './ui/elevation-profile/elevation-profile.component';
import { GameHudComponent } from './ui/game-hud/game-hud.component';
import { GameMenuComponent } from './ui/game-menu/game-menu.component';
import * as geo from './ui/map-geometry';
import { MapModeComponent } from './ui/map-mode/map-mode.component';
import { MiniMapComponent } from './ui/mini-map/mini-map.component';

type Phase = 'loading' | 'racing';
const HUD_INTERVAL_S = 0.1;
/** Longest gap between two frames that still counts as riding time. */
const MAX_FRAME_GAP_S = 1;
/** Longest animation step per frame (camera smoothing stays stable). */
const MAX_RENDER_STEP_S = 0.5;
/** Frame interval while the workout is paused. */
const PAUSED_FRAME_S = 0.2;
/** Speech bubble: distance to the viewport edges, gap above the head, tail kept off the corners. */
const BUBBLE_MARGIN_PX = 8;
const BUBBLE_GAP_PX = 8;
const BUBBLE_TAIL_INSET_PX = 14;

/**
 * "Ride with grandma": a 3D ride on hardcoded routes, driven by the home-trainer's live power.
 * Grandma is a riding companion: she stays beside you while you hold the workout target,
 * rolls ahead and waits when you fade, and lights her rockets to follow you when you overdo it.
 */
@Component({
  selector: 'app-grandma-game',
  standalone: true,
  imports: [
    DecimalPipe,
    IconComponent,
    TranslatePipe,
    GameHudComponent,
    GameMenuComponent,
    MiniMapComponent,
    MapModeComponent,
    ElevationProfileComponent,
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

  @ViewChild('stage') private stageRef?: ElementRef<HTMLDivElement>;
  @ViewChild('bubble') private bubbleRef?: ElementRef<HTMLDivElement>;
  @HostBinding('class.hidden') get hidden(): boolean {
    return !this.active;
  }

  private readonly ngZone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly auth = inject(AuthService);

  readonly prefs = loadPreferences();
  readonly phase = signal<Phase>('loading');
  map: RouteMap = findMap(this.prefs.mapId);
  readonly hud = signal<HudSnapshot | null>(null);
  readonly miniMap = signal<geo.MiniMapGeometry | null>(null);
  readonly profile = signal<geo.ProfileGeometry | null>(null);
  readonly riderPoint = signal<geo.Point | null>(null);
  readonly grandmaPoint = signal<geo.Point | null>(null);
  readonly heading = signal(0);
  /** Read by the template; its quote/toast refresh with the HUD (every HUD_INTERVAL_S). */
  readonly narrator = new GameNarrator(Math.random, localQuoteMemory());
  // The template reads the scene host's own fields (loading, show3d, quality): it reports
  // their changes through this callback, so the view is marked by hand.
  readonly view = new SceneHost(() => {
    this.cdr.markForCheck();
    this.emitReady();
  });
  /** Lifetime cookies (all rides), and the outfits they unlocked for grandma. */
  readonly jarTotal = signal(loadCookieTotal());
  outfits: OutfitId[] = unlockedOutfits(this.jarTotal());
  /** Cookies still needed for grandma's next outfit (null when she has them all). */
  readonly cookiesToNextOutfit = computed(() => {
    const total = this.jarTotal();
    const next = nextOutfit(total);
    return next ? next.cookies - total : null;
  });
  readonly browserFullscreen = signal(!!document.fullscreenElement);

  private session?: GameSession;
  private readonly audio = new GameAudio();
  private animationId?: number;
  private lastFrame = 0;
  private hudTimer = 0;
  private destroyed = false;
  private wasBoosting = false;
  private sinceRender = 0;
  private lastGrade = Number.NaN;
  private ready = false;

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
    this.map = findMap(id);
    this.phase.set('loading');
    this.emitReady();
    // Let the loading screen paint before the (synchronous) world build.
    await new Promise((resolve) => setTimeout(resolve, 30));
    if (this.destroyed) return;
    const session = new GameSession(this.map, this.auth.currentUser?.weightKg);
    this.session = session;
    this.miniMap.set(geo.miniMapGeometry(this.map, this.session.track));
    this.profile.set(geo.profileGeometry(this.map, this.session.track));
    this.narrator.welcome(0);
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
    savePreferences(this.prefs);
    if (this.phase() === 'racing') await this.buildScene();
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
    this.emitGrade(tick.race.riderDist, session);
    // Paused: the world stands still, so a few frames a second spare the laptop's battery.
    // Hidden behind the data view: the ride goes on, nothing is drawn.
    this.sinceRender += elapsed;
    if (!this.active) {
      this.sinceRender = 0;
    } else if (!this.paused || this.sinceRender >= PAUSED_FRAME_S) {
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
    if (this.active) this.positionBubble();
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
      const before = this.jarTotal();
      const total = before + play.cookiesCollected;
      this.jarTotal.set(total);
      saveCookieTotal(total);
      const unlocked = newlyUnlocked(before, total);
      if (unlocked.length) {
        this.outfits = unlockedOutfits(total);
        this.view.setOutfits(this.outfits);
        const last = unlocked[unlocked.length - 1];
        this.audio.fanfare();
        this.narrator.outfitUnlocked(last.icon, outfitToastKey(last.id), t);
      }
    }
  }

  private refreshHud(): void {
    const session = this.session;
    if (!session || this.destroyed) return;
    this.hud.set(session.snapshot());
    const r = session.track.sample(session.race.riderDist);
    const g = session.track.sample(session.race.grandmaDist);
    const miniMap = this.miniMap();
    this.riderPoint.set(miniMap?.project(r.x, r.y) ?? null);
    this.grandmaPoint.set(miniMap?.project(g.x, g.y) ?? null);
    this.heading.set(r.heading);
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
    // Kept inside the viewport (on a phone grandma is often near an edge); the tail still points
    // at her head. Sizes only change with the text, so these reads rarely force a layout.
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const viewport = el.parentElement;
    const maxX = (viewport?.clientWidth ?? width) - BUBBLE_MARGIN_PX - width;
    const left = clamp(p.x - width / 2, BUBBLE_MARGIN_PX, Math.max(BUBBLE_MARGIN_PX, maxX));
    const top = Math.max(BUBBLE_MARGIN_PX, p.y - height - BUBBLE_GAP_PX);
    const tail = clamp(p.x - left, BUBBLE_TAIL_INSET_PX, width - BUBBLE_TAIL_INSET_PX);
    el.style.visibility = 'visible';
    el.style.transform = `translate(${left}px, ${top}px)`;
    el.style.setProperty('--tail-x', `${tail}px`);
  }
}

function outfitToastKey(id: OutfitId): string {
  return 'GRANDMA_GAME.TOAST_OUTFIT_' + id.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
