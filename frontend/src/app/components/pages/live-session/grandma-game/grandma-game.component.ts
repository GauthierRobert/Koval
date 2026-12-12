import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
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
import { AuthService } from '../../../../services/auth.service';
import { GameAudio } from './audio/game-audio';
import { GameNarrator } from './engine/game-narrator';
import { GameSession, HudSnapshot } from './engine/game-session';
import { localQuoteMemory } from './engine/grandma-quotes';
import { localRecordStore } from './engine/ride-records';
import type { RideStage } from './engine/workout-stage';
import { loadPreferences } from './game-preferences';
import { GameSettings } from './game-settings';
import { LOCK_M } from './engine/world-route';
import { REGIONS } from './maps/world/world-regions';
import type { Region } from './maps/world/world-types';
import { RouteStart, sameStart } from './maps/world/world-starts';
import { WORLD_INDEX } from './maps/world/world-map';
import { every, RideLoop } from './ride-loop';
import { RideMarkers } from './ride-markers';
import { RideNarration } from './ride-narration';
import { RideOutcome, RideProgress } from './ride-progress';
import { watchBattery } from './sketch/power-source';
import { rideReport } from './sketch/ride-report';
import type { Course } from './sketch/sketch-course';
import { buildCourse } from './sketch/sketch-route';
import { SketchScene } from './sketch/sketch-scene';
import { GameHudComponent } from './ui/game-hud/game-hud.component';
import { GameMenuComponent } from './ui/game-menu/game-menu.component';
import { JunctionCardComponent, JunctionView } from './ui/junction-card/junction-card.component';
import { LoadingScreenComponent, TIP_COUNT } from './ui/loading-screen/loading-screen.component';
import { MapModeComponent } from './ui/map-mode/map-mode.component';
import { saveRidePhoto } from './ui/photo';
import { RideSideStackComponent } from './ui/side-stack/side-stack.component';

type Phase = 'loading' | 'racing';
/** The overlay is refreshed five times a second: numbers do not read any faster. */
const HUD_INTERVAL_S = 0.2;
/**
 * Ride steps per second. The picture carries the riders on between two reports at their
 * speed, so this only sets how soon a change of power shows (50 ms), not how smooth it is.
 */
const RIDE_HZ = 20;
/** Steps per second while the game is hidden behind the data view: only the ride advances. */
const HIDDEN_HZ = 10;
/** The ride's recap is handed to the host this often (and shown when the ride ends). */
const RECAP_INTERVAL_S = 5;
/** The ghost is saved every n-th recap (once a minute): a closed tab never says goodbye. */
const GHOST_SAVE_EVERY = 12;
/** The drawn stretch of road is moved on once the rider is this far into it, metres. */
const COURSE_SLIDE_M = 2500;
/** The junction card shows once the choice is this close to being made for the rider. */
const JUNCTION_SHOWN_M = 4000;

/**
 * "Ride with grandma": a ride drawn in pen and watercolour, driven by the home-trainer's
 * live power. Grandma stays beside you while you hold the workout target, rolls ahead and
 * waits when you fade, and lights her rockets to follow you when you overdo it.
 */
@Component({
  selector: 'app-grandma-game',
  standalone: true,
  imports: [
    TranslatePipe,
    GameHudComponent,
    GameMenuComponent,
    MapModeComponent,
    RideSideStackComponent,
    LoadingScreenComponent,
    JunctionCardComponent,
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
  @Input() workoutStage: RideStage | null = null;
  /** Where in the world the ride starts; changing it starts again from there. */
  @Input() start: RouteStart = loadPreferences().start;
  /** False while another view is shown: the ride goes on but nothing is drawn. */
  @Input() active = true;
  /** False before the workout has started: the world waits behind the start menu. */
  @Input() started = true;
  /** Road gradient under the rider, in % (0.5 steps), for SIM mode on the trainer. */
  @Output() gradeChange = new EventEmitter<number>();
  /** True once the world is drawn (or the 2D map when the browser cannot draw it). */
  @Output() readyChange = new EventEmitter<boolean>();
  /** The ride so far in a few numbers, refreshed every few seconds, for the end summary. */
  @Output() recapChange = new EventEmitter<RideOutcome>();

  @ViewChild('stage') private stageRef?: ElementRef<HTMLDivElement>;

  /**
   * The bottom dock's height as `--dock-h` on the host: on phones the dock takes a large,
   * changing share of the screen, and the banners (toast, attack, junction) sit just above it.
   */
  @ViewChild('dock') private set dockRef(ref: ElementRef<HTMLElement> | undefined) {
    this.dockObserver?.disconnect();
    this.dockObserver = undefined;
    if (!ref || typeof ResizeObserver === 'undefined') return;
    const host = this.host.nativeElement;
    this.dockObserver = new ResizeObserver(([entry]) => {
      const height = Math.round(entry.target.getBoundingClientRect().height);
      host.style.setProperty('--dock-h', `${height}px`);
    });
    this.dockObserver.observe(ref.nativeElement);
  }
  private dockObserver?: ResizeObserver;
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  @HostBinding('class.hidden') get hidden(): boolean {
    return !this.active;
  }

  private readonly ngZone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);

  private readonly audio = new GameAudio();
  // The scene reports changes of its own fields (loading, shown, quality) through this.
  readonly view = new SketchScene(
    () =>
      this.ngZone.run(() => {
        this.cdr.markForCheck();
        this.emitReady();
      }),
    (level) => this.settings.rememberTier(level),
  );
  readonly settings: GameSettings = new GameSettings(this.view, this.audio, () =>
    this.buildScene(),
  );
  readonly phase = signal<Phase>('loading');
  /** The region the ride starts in. */
  region: Region = regionOf(this.settings.prefs.start);
  readonly junction = signal<JunctionView | null>(null);
  readonly hud = signal<HudSnapshot | null>(null);
  readonly markers = new RideMarkers();
  readonly narrator = new GameNarrator(Math.random, localQuoteMemory());
  readonly progress = new RideProgress();
  readonly tip = signal(1);
  readonly flash = signal(false);

  private session?: GameSession;
  private readonly records = localRecordStore();
  private readonly narration = new RideNarration(this.narrator, this.audio);
  private recaps = 0;
  private readonly recapDue = every(RECAP_INTERVAL_S);
  private readonly hudDue = every(HUD_INTERVAL_S);
  private destroyed = false;
  private lastGrade = Number.NaN;
  /** The stretch of road being drawn, and the road's version it was built from. */
  private course: Course | null = null;
  private courseVersion = -1;
  private rideId = '';
  private ready = false;
  private readonly loop = new RideLoop(
    () => (this.active ? RIDE_HZ : HIDDEN_HZ),
    (elapsed) => this.advance(elapsed),
  );
  private readonly stopBatteryWatch = watchBattery((on) => (this.settings.onBattery = on));
  private readonly say = (key: string) => this.translate.instant(key) as string;

  ngOnInit(): void {
    void this.startRide(this.start);
  }

  ngOnChanges(changes: SimpleChanges): void {
    const block = changes['blockIndex'];
    if (block && !block.firstChange && this.session)
      this.narration.blockStarted(this.workoutStage, this.session.race.rideSeconds);
    const start = changes['start'];
    if (start && !start.firstChange && !sameStart(start.currentValue, start.previousValue))
      void this.startRide(start.currentValue);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.dockObserver?.disconnect();
    this.stopRide();
    this.view.dispose();
    this.audio.dispose();
    this.stopBatteryWatch();
    if (this.ready) this.readyChange.emit(false);
  }

  /** Emitted on change only; `phase` and `view.loading` together say the ride is ready. */
  private emitReady(): void {
    const ready = !this.destroyed && this.phase() === 'racing' && this.view.loading === null;
    if (ready === this.ready) return;
    this.ready = ready;
    this.readyChange.emit(ready);
  }

  async startRide(start: RouteStart): Promise<void> {
    this.stopRide();
    this.settings.startRide(start);
    this.region = regionOf(start);
    this.rideId = `ride-${Date.now()}`;
    this.progress.startRide(this.settings.ambiance);
    this.tip.set(1 + (this.settings.prefs.rides % TIP_COUNT));
    this.phase.set('loading');
    this.emitReady();
    // Let the loading screen paint before the (synchronous) world build.
    await new Promise((resolve) => setTimeout(resolve, 30));
    if (this.destroyed) return;
    const session = new GameSession(start, this.auth.currentUser?.weightKg, this.records);
    this.session = session;
    this.markers.start(session);
    this.narration.welcome(this.progress.openChallenge);
    this.phase.set('racing');
    // Synchronous render: buildScene needs the #stage element of the racing view.
    this.cdr.detectChanges();
    this.buildScene();
    this.refreshHud();
    // Without a picture the scene never reports: the 2D map is ready right away.
    this.emitReady();
    this.ngZone.runOutsideAngular(() => this.loop.start());
  }

  /** Saves the view on screen as a picture, captioned with the route and the ride so far. */
  async takePhoto(): Promise<void> {
    const session = this.session;
    const frame = session && (await this.view.capture());
    if (!session || !frame || this.destroyed) return;
    const region = REGIONS[session.region];
    saveRidePhoto(frame, { id: region.id, name: this.say(region.nameKey) }, session.snapshot());
    this.audio.bell();
    this.narrator.notice('camera', 'GRANDMA_GAME.TOAST_PHOTO', session.race.rideSeconds);
    this.flash.set(true);
    setTimeout(() => this.flash.set(false), 250);
  }

  retryScene(): void {
    this.view.retry();
    this.buildScene();
  }

  private buildScene(): void {
    const stage = this.stageRef?.nativeElement;
    const session = this.session;
    if (!stage || !session || this.phase() !== 'racing') return;
    const prefs = this.settings.prefs;
    const course = this.buildCourse(session, null);
    this.ngZone.runOutsideAngular(() =>
      this.view.start(stage, course, {
        quality: prefs.quality,
        autoCeiling: prefs.autoLevel,
        ambiance: this.settings.ambiance,
        maxFps: this.settings.maxFps(false),
        outfits: this.progress.outfits,
      }),
    );
  }

  /** Picks the road at the junction ahead (index among its roads, left to right). */
  chooseRoad(index: number): void {
    const session = this.session;
    if (!session) return;
    session.choose(index);
    this.extendCourse(session);
    this.refreshHud();
  }

  private buildCourse(session: GameSession, prev: Course | null): Course {
    const course = buildCourse(
      this.rideId,
      session.track,
      session.race.riderDist,
      {
        start: this.say('GRANDMA_GAME.ARCH_START'),
      },
      prev,
    );
    this.course = course;
    this.courseVersion = session.track.version;
    return course;
  }

  /**
   * Hands the picture a new stretch of road when the road ahead changed (a junction was
   * decided or the rider picked another road) or the rider is well into the stretch drawn:
   * only the road around the rider is ever held by the picture.
   */
  private extendCourse(session: GameSession): void {
    const course = this.course;
    if (!course) return;
    const moved = session.race.riderDist - course.origin > COURSE_SLIDE_M;
    if (session.track.version === this.courseVersion && !moved) return;
    this.view.setCourse(this.buildCourse(session, course));
  }

  private stopRide(): void {
    this.loop.stop();
    this.view.teardown();
    // The ride becomes the ghost of the next ones when it beats the current ghost.
    this.session?.finish();
    if (this.session) this.record(this.session);
    this.session = undefined;
  }

  private advance(elapsed: number): void {
    const session = this.session;
    if (!session) return;
    const tick = session.advance(elapsed, {
      powerW: this.currentPower,
      targetW: this.targetPower,
      paused: this.paused,
    });
    this.narration.react(tick, session, this.cadence);
    if (this.recapDue(elapsed)) {
      if (++this.recaps % GHOST_SAVE_EVERY === 0) session.finish();
      this.ngZone.run(() => this.record(session));
    }
    this.emitGrade(tick.race.riderDist, session);
    if (this.active) this.extendCourse(session);
    // Drawn on every screen refresh from this report; nothing is drawn while hidden.
    this.view.update({ visible: this.active, maxFps: this.settings.maxFps(this.paused) });
    if (this.active)
      this.view.report(
        rideReport(tick, {
          lapDistance: tick.race.riderDist,
          cadence: this.cadence,
          effort: this.targetPower > 0 ? this.currentPower / this.targetPower : 0,
          paused: this.paused || !this.started,
          speech: this.narration.spoken(this.say),
          banner: this.narration.banner(this.workoutStage, tick.race.riderSpeed, this.say),
        }),
      );
    if (this.hudDue(elapsed)) this.refreshHud();
  }

  /** Rounded to 0.5 % and sent only on change: the trainer is not flooded with commands. */
  private emitGrade(distance: number, session: GameSession): void {
    const grade = Math.round(session.track.gradientAt(distance) * 200) / 2;
    if (grade === this.lastGrade) return;
    this.lastGrade = grade;
    this.ngZone.run(() => this.gradeChange.emit(grade));
  }

  /** Adds the ride so far to the career, announces new badges and tells the host. */
  private record(session: GameSession): void {
    const { outcome, won, challengeWon, unlocked } = this.progress.record(session.recap());
    if (unlocked.length) this.view.setOutfits(this.progress.outfits);
    this.narration.announce(won, challengeWon, unlocked, session.race.rideSeconds);
    this.recapChange.emit(outcome);
  }

  private refreshHud(): void {
    const session = this.session;
    if (!session || this.destroyed) return;
    const hud = session.snapshot();
    this.hud.set(hud);
    this.markers.refresh(session, hud);
    this.junction.set(junctionView(session));
  }
}

function regionOf(start: RouteStart): Region {
  return REGIONS[WORLD_INDEX.node(start.node)?.region ?? 'polder'];
}

/** The junction ahead for its card; null while it is still far. */
function junctionView(session: GameSession): JunctionView | null {
  const route = session.track;
  const d = session.race.riderDist;
  const j = route.junction;
  const toDecide = j.at - LOCK_M - d;
  if (toDecide > JUNCTION_SHOWN_M) return null;
  const here = j.node.region;
  const turn = route.nextTurn(d);
  return {
    place: j.node.name,
    distance: Math.max(0, j.at - d),
    toDecide: Math.max(0, toDecide),
    options: j.options.map((o) => ({
      name: o.to.name,
      regionKey: REGIONS[o.to.region].nameKey,
      turn: o.turn,
      newRegion: o.to.region !== here,
    })),
    chosen: j.chosen,
    byUser: j.byUser,
    next:
      turn && turn.at < j.at && turn.turn !== 'straight'
        ? { turn: turn.turn, name: turn.to.name, distance: turn.at - d }
        : null,
  };
}
